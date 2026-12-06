import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import worker from '../worker/app.mjs';
import { handleForm } from '../worker/forms.mjs';
import { handleProject } from '../worker/projects.mjs';
import { SMS_ALERTS_PER_HOUR, sendSmsAlert } from '../worker/sms.mjs';

// No outbound network. Twilio is a mocked fetch, and the cap uses in-memory SQLite.
globalThis.fetch = async () => { throw new Error('Outbound network is forbidden in sms tests'); };

const NOW = Date.UTC(2026, 11, 6, 15, 0);
const HOUR = 60 * 60 * 1000;
const ORIGIN = 'https://forms.example.test';
const SID = 'ACaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa';
const TOKEN = 'synthetic-twilio-auth-token-0001';
const FROM = '+15555550199';
const TO = '+15555550100';
const SERVICE = 'MGbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb';
const REVIEW = 'Review at https://shecodesokc.com/admin';
const TWILIO = {
  TWILIO_ACCOUNT_SID: SID,
  TWILIO_AUTH_TOKEN: TOKEN,
  TWILIO_FROM_NUMBER: FROM,
  ALERT_SMS_TO: TO,
};
const valid = {
  ask: { name: 'Secret Name', email: 'person@example.test', topic: 'question', message: 'Secret note from the form' },
  job: { company: 'Test Company', title: 'Developer', location: 'Remote', url: 'https://example.test/jobs/1', description: 'A test role', email: 'person@example.test' },
  volunteer: { name: 'Secret Name', email: 'person@example.test', role: 'Greeter', message: 'Secret note from the form' },
  newsletter: { email: 'person@example.test', consent: 'yes' },
};
const projectFields = {
  name: 'Secret Name', email: 'person@example.test', title: 'Private build',
  link: 'https://example.test/engine', description: 'Secret project details',
  screenshot: '', social: '', consent: 'yes', website: '',
};

function setup(t, overrides = {}, { formsOnly = false } = {}) {
  const sql = new DatabaseSync(':memory:');
  if (formsOnly) {
    sql.exec(readFileSync(new URL('../worker/migrations/0001_forms.sql', import.meta.url), 'utf8'));
  } else {
    const migrations = new URL('../worker/migrations/', import.meta.url);
    for (const file of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
      sql.exec(readFileSync(new URL(file, migrations), 'utf8'));
    }
  }
  t.after(() => sql.close());
  const db = {
    prepare(query) {
      const statement = sql.prepare(query);
      let values = [];
      return {
        bind(...args) { values = args; return this; },
        async first() { return statement.get(...values) || null; },
        async all() { return { success: true, results: statement.all(...values) }; },
        async run() { return { success: true, meta: { changes: statement.run(...values).changes } }; },
      };
    },
  };
  const env = {
    FORMS_ENABLED: 'true', FORMS_DB: db, FORM_ALLOWED_ORIGINS: ORIGIN,
    FORM_RATE_LIMIT_SECRET: 'synthetic-test-key-not-a-real-secret-12345',
    FORM_RETENTION_DAYS: '30', FORM_NOTIFICATION_MODE: 'manual', ...overrides,
  };
  return {
    sql, env,
    rows: () => sql.prepare('SELECT * FROM form_submissions').all(),
    projects: () => sql.prepare('SELECT * FROM project_submissions').all(),
    alerts: () => sql.prepare('SELECT kind, created_at FROM sms_alerts ORDER BY id').all(),
  };
}

function request(form = 'volunteer', fields = {}, headers = {}) {
  const body = new URLSearchParams({ 'form-name': form, website: '', ...valid[form], ...fields });
  return new Request(`${ORIGIN}/api/forms`, {
    method: 'POST', body,
    headers: { Origin: ORIGIN, 'CF-Connecting-IP': '192.0.2.10', 'Sec-Fetch-Site': 'same-origin', ...headers },
  });
}

function projectRequest(fields = {}, headers = {}) {
  const body = new URLSearchParams({ ...projectFields, ...fields });
  return new Request(`${ORIGIN}/api/projects`, {
    method: 'POST', body,
    headers: { Origin: ORIGIN, 'CF-Connecting-IP': '192.0.2.24', 'Sec-Fetch-Site': 'same-origin', ...headers },
  });
}

function capture(t, respond) {
  const calls = [];
  const tasks = [];
  const logs = [];
  const original = console.error;
  console.error = (...args) => {
    const line = args.map((part) => String(part)).join(' ');
    if (line.includes('ExperimentalWarning')) return;
    logs.push(line);
  };
  t.after(() => { console.error = original; });
  return {
    calls, logs,
    ctx: { waitUntil(task) { tasks.push(Promise.resolve(task)); } },
    done: () => Promise.all(tasks),
    fetcher: async (url, init) => {
      calls.push({ url: String(url), init });
      if (respond) return respond(url, init);
      return new Response('{}', { status: 201 });
    },
  };
}

function assertNoSubmitterData(call) {
  const visible = `${call.url}\n${call.init.body}`;
  assert.ok(!visible.includes('person@example.test'));
  assert.ok(!visible.includes('Secret Name'));
  assert.ok(!visible.includes('Secret note'));
  assert.ok(!visible.includes('Secret project'));
  assert.ok(!visible.includes(TOKEN));
  assert.ok(!call.url.includes(TO));
}

function assertTwilio(call, body, { from = FROM, service = null } = {}) {
  assert.equal(call.init.method, 'POST');
  assert.equal(call.init.redirect, 'error');
  assert.equal(call.url, `https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages.json`);
  assert.equal(call.init.headers.Authorization, `Basic ${Buffer.from(`${SID}:${TOKEN}`).toString('base64')}`);
  assert.equal(call.init.headers['Content-Type'], 'application/x-www-form-urlencoded');
  assert.ok(call.init.signal);
  const params = new URLSearchParams(call.init.body);
  assert.equal(params.get('To'), TO);
  assert.equal(params.get('From'), from);
  assert.equal(params.get('MessagingServiceSid'), service);
  assert.equal(params.get('Body'), body);
  assertNoSubmitterData(call);
}

test('a saved form texts Twilio once, in the background, with no submitter data', async (t) => {
  assert.equal(SMS_ALERTS_PER_HOUR, 20);
  const cap = capture(t);
  const { env, rows, alerts } = setup(t, TWILIO);
  let release = () => {};
  const pending = new Promise((resolve) => {
    release = () => resolve(new Response('{}', { status: 201 }));
  });
  const fetcher = async (url, init) => {
    cap.calls.push({ url: String(url), init });
    return pending;
  };
  const response = await Promise.race([
    handleForm(request('volunteer'), env, cap.ctx, NOW, fetcher),
    new Promise((_, reject) => setTimeout(() => reject(new Error('receipt waited for Twilio')), 1000)),
  ]);
  assert.equal(response.status, 201);
  assert.equal(rows().length, 1);
  assert.equal(cap.calls.length, 1);
  release();
  await cap.done();
  assertTwilio(cap.calls[0], `SheCodesOKC: new Volunteer form submission. ${REVIEW}`);
  assert.equal(alerts().length, 1);
  assert.equal(alerts()[0].kind, 'volunteer');
  assert.deepEqual(cap.logs, []);
  const duplicate = await handleForm(request('volunteer'), env, cap.ctx, NOW + 1000, fetcher);
  assert.equal(duplicate.status, 200);
  await cap.done();
  assert.equal(cap.calls.length, 1);
  assert.equal(rows().length, 1);
});

test('each saved form uses its own label and a project says there is a project to review', async (t) => {
  const cap = capture(t);
  const { env } = setup(t, TWILIO);
  const expected = {
    ask: `SheCodesOKC: new Ask form submission. ${REVIEW}`,
    job: `SheCodesOKC: new Job form submission. ${REVIEW}`,
    volunteer: `SheCodesOKC: new Volunteer form submission. ${REVIEW}`,
    newsletter: `SheCodesOKC: new Newsletter form submission. ${REVIEW}`,
  };
  for (const form of Object.keys(expected)) {
    assert.equal((await handleForm(request(form), env, cap.ctx, NOW, cap.fetcher)).status, 201);
  }
  await cap.done();
  assert.equal(cap.calls.length, 4);
  cap.calls.forEach((call, index) => assertTwilio(call, expected[Object.keys(expected)[index]]));

  const project = await handleProject(projectRequest(), env, NOW, cap.fetcher, cap.ctx);
  assert.equal(project.status, 201);
  await cap.done();
  assertTwilio(cap.calls[4], `SheCodesOKC: new project to review. ${REVIEW}`);
  const again = await handleProject(projectRequest(), env, NOW + 1, cap.fetcher, cap.ctx);
  assert.equal(again.status, 200);
  await cap.done();
  assert.equal(cap.calls.length, 5);
});

test('a messaging service is sent instead of the from number when both are set', async (t) => {
  const cap = capture(t);
  const { env } = setup(t, { ...TWILIO, TWILIO_MESSAGING_SERVICE_SID: SERVICE });
  assert.equal((await handleForm(request('job'), env, cap.ctx, NOW, cap.fetcher)).status, 201);
  await cap.done();
  assertTwilio(cap.calls[0], `SheCodesOKC: new Job form submission. ${REVIEW}`, { from: null, service: SERVICE });
});

test('rejected submissions do not send a text', async (t) => {
  const cap = capture(t);
  const { env, rows } = setup(t, TWILIO);
  assert.equal((await handleForm(request('volunteer', { website: 'bot-filled' }), env, cap.ctx, NOW, cap.fetcher)).status, 400);
  assert.equal((await handleForm(request('ask', { email: 'not-an-email' }), env, cap.ctx, NOW, cap.fetcher)).status, 400);
  assert.equal((await handleForm(request('volunteer', {}, { Origin: 'https://evil.example.test' }), env, cap.ctx, NOW, cap.fetcher)).status, 403);
  assert.equal((await handleForm(request('newsletter', { consent: 'no' }), env, cap.ctx, NOW, cap.fetcher)).status, 400);
  const turnstile = capture(t);
  const guarded = setup(t, { ...TWILIO, TURNSTILE_SECRET_KEY: 'real-turnstile-secret-not-the-test-key' });
  const failedCheck = await handleForm(
    request('ask', { 'cf-turnstile-response': 'bad-token', message: 'Different note' }),
    guarded.env, turnstile.ctx, NOW, async (url) => {
      turnstile.calls.push({ url: String(url), init: {} });
      return new Response(JSON.stringify({ success: false }), { status: 200 });
    },
  );
  assert.equal(failedCheck.status, 400);
  await turnstile.done();
  assert.deepEqual(turnstile.calls.map((call) => call.url), ['https://challenges.cloudflare.com/turnstile/v0/siteverify']);
  for (let i = 0; i < 5; i++) {
    assert.equal((await handleForm(request('volunteer', { message: `Note ${i}` }), env, cap.ctx, NOW + i, cap.fetcher)).status, 201);
  }
  await cap.done();
  assert.equal(cap.calls.length, 5);
  const limited = await handleForm(request('volunteer', { message: 'Note 6' }), env, cap.ctx, NOW + 10, cap.fetcher);
  assert.equal(limited.status, 429);
  await cap.done();
  assert.equal(cap.calls.length, 5);
  assert.equal(rows().length, 5);
  const project = await handleProject(projectRequest({ website: 'filled-by-a-bot' }), env, NOW, cap.fetcher, cap.ctx);
  assert.equal(project.status, 400);
  await cap.done();
  assert.equal(cap.calls.length, 5);
});

test('missing or unusable Twilio config skips the text and still saves the form', async (t) => {
  const cases = [
    ['no twilio env', {}],
    ['blank sid', { ...TWILIO, TWILIO_ACCOUNT_SID: '  ' }],
    ['blank token', { ...TWILIO, TWILIO_AUTH_TOKEN: '' }],
    ['blank destination', { ...TWILIO, ALERT_SMS_TO: '' }],
    ['no sender', { TWILIO_ACCOUNT_SID: SID, TWILIO_AUTH_TOKEN: TOKEN, ALERT_SMS_TO: TO }],
    ['short token', { ...TWILIO, TWILIO_AUTH_TOKEN: 'too-short-token' }],
    ['local phone', { ...TWILIO, ALERT_SMS_TO: '405-555-0100' }],
  ];
  for (const [label, overrides] of cases) {
    const cap = capture(t);
    const { env, rows } = setup(t, overrides);
    const response = await handleForm(request('ask', { message: label }), env, cap.ctx, NOW, () => {
      cap.calls.push('fetch');
      throw new Error(`must not text ${TO} ${TOKEN}`);
    });
    assert.equal(response.status, 201, label);
    await cap.done();
    assert.equal(cap.calls.length, 0, label);
    assert.equal(cap.logs.length, 0, label);
    assert.equal(rows().length, 1, label);
  }
});

test('a Twilio error or a missing cap table still returns a saved receipt', async (t) => {
  const cap = capture(t);
  const { env, rows } = setup(t, TWILIO);
  const response = await handleForm(request('volunteer', { message: 'Provider is down' }), env, cap.ctx, NOW, async () => {
    return new Response(JSON.stringify({ to: TO, token: TOKEN, message: 'authenticate' }), { status: 401 });
  });
  assert.equal(response.status, 201);
  await cap.done();
  assert.equal(rows().length, 1);
  const logged = cap.logs.join('\n');
  assert.match(logged, /sms alert failed: 401/);
  assert.ok(!logged.includes(TO));
  assert.ok(!logged.includes(TOKEN));
  assert.ok(!logged.includes(SID));

  const thrown = capture(t);
  const second = setup(t, TWILIO);
  const crashed = await handleForm(request('newsletter', { email: 'other@example.test' }), second.env, thrown.ctx, NOW, async () => {
    throw new Error(`network ${TO} ${TOKEN} ${SID}`);
  });
  assert.equal(crashed.status, 201);
  await thrown.done();
  assert.equal(second.rows().length, 1);
  const crashLog = thrown.logs.join('\n');
  assert.match(crashLog, /sms alert failed/);
  assert.ok(!crashLog.includes(TO));
  assert.ok(!crashLog.includes(TOKEN));
  assert.ok(!crashLog.includes(SID));

  const missing = capture(t);
  const bare = setup(t, TWILIO, { formsOnly: true });
  const saved = await handleForm(request('ask', { message: 'No cap table yet' }), bare.env, missing.ctx, NOW, () => {
    missing.calls.push('fetch');
    throw new Error(`must not call ${TO}`);
  });
  assert.equal(saved.status, 201);
  await missing.done();
  assert.equal(bare.rows().length, 1);
  assert.equal(missing.calls.length, 0);
  assert.match(missing.logs.join('\n'), /sms alert skipped/);
  assert.ok(!missing.logs.join('\n').includes(TO));
});

test('the hourly D1 cap stops another text without failing the next saved form', async (t) => {
  const cap = capture(t);
  const { env, rows, alerts } = setup(t, TWILIO);
  for (let i = 0; i < SMS_ALERTS_PER_HOUR; i++) {
    assert.equal(await sendSmsAlert(env, 'ask', NOW + i, cap.fetcher), true);
  }
  const response = await handleForm(request('volunteer', { message: 'over the cap' }), env, cap.ctx, NOW + 30, cap.fetcher);
  assert.equal(response.status, 201);
  await cap.done();
  assert.equal(cap.calls.length, SMS_ALERTS_PER_HOUR);
  assert.equal(rows().length, 1);
  assert.equal(alerts().length, SMS_ALERTS_PER_HOUR);
  const logged = cap.logs.join('\n');
  assert.match(logged, /sms alert skipped: hourly cap/);
  assert.ok(!logged.includes(TO));
  assert.ok(!logged.includes(TOKEN));
  assert.equal(await sendSmsAlert(env, 'newsletter', NOW + HOUR + SMS_ALERTS_PER_HOUR, cap.fetcher), true);
  assert.equal(cap.calls.length, SMS_ALERTS_PER_HOUR + 1);
});

test('the Pages function passes waitUntil through to the text', async (t) => {
  const cap = capture(t);
  const { env } = setup(t, TWILIO);
  const previous = globalThis.fetch;
  globalThis.fetch = cap.fetcher;
  t.after(() => { globalThis.fetch = previous; });
  const response = await worker.fetch(request('volunteer', { message: 'Through the entry' }), env, cap.ctx);
  assert.equal(response.status, 201);
  await cap.done();
  assert.equal(cap.calls.length, 1);
  assert.equal(new URLSearchParams(cap.calls[0].init.body).get('Body'), `SheCodesOKC: new Volunteer form submission. ${REVIEW}`);
});
