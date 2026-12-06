import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { handleForm } from '../worker/forms.mjs';
import { handleProject } from '../worker/projects.mjs';
import { MAX_SMS_ALERTS_PER_HOUR } from '../worker/sms.mjs';

const NOW = Date.UTC(2026, 11, 6, 2, 0);
const HOUR = 60 * 60 * 1000;
const ORIGIN = 'https://forms.example.test';
const SID = `AC${'1'.repeat(32)}`;
const TOKEN = '2'.repeat(32);
const FROM = '+15555550100';
const TO = '+15555550199';
const SERVICE = `MG${'3'.repeat(32)}`;
const REVIEW = 'https://shecodesokc.com/admin';
const MESSAGES = {
  ask: `SheCodesOKC: new Ask form submission. Review at ${REVIEW}`,
  job: `SheCodesOKC: new Job form submission. Review at ${REVIEW}`,
  volunteer: `SheCodesOKC: new Volunteer form submission. Review at ${REVIEW}`,
  newsletter: `SheCodesOKC: new Newsletter form submission. Review at ${REVIEW}`,
  project: `SheCodesOKC: new project to review. Review at ${REVIEW}`,
};
const forms = {
  ask: { name: 'Unique Submitter', email: 'person@example.test', topic: 'question', message: 'UNIQUE-BODY-7f3a' },
  job: { company: 'Test Company', title: 'Developer', location: 'Remote', url: 'https://example.test/jobs/1', description: 'A test role', email: 'person@example.test' },
  volunteer: { name: 'Unique Submitter', email: 'person@example.test', role: 'Greeter', message: 'UNIQUE-BODY-7f3a' },
  newsletter: { email: 'person@example.test', consent: 'yes' },
};

function setup(t, { files = null, overrides = {} } = {}) {
  const sql = new DatabaseSync(':memory:');
  const dir = new URL('../worker/migrations/', import.meta.url);
  const names = files ?? readdirSync(dir).filter((name) => name.endsWith('.sql')).sort();
  for (const name of names) sql.exec(readFileSync(new URL(name, dir), 'utf8'));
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
    FORM_RETENTION_DAYS: '30', FORM_NOTIFICATION_MODE: 'manual',
    TWILIO_ACCOUNT_SID: SID, TWILIO_AUTH_TOKEN: TOKEN,
    TWILIO_FROM_NUMBER: FROM, ALERT_SMS_TO: TO,
    ...overrides,
  };
  return {
    sql, env,
    saved: () => sql.prepare('SELECT * FROM form_submissions').all(),
    projects: () => sql.prepare('SELECT * FROM project_submissions').all(),
    alerts: () => sql.prepare('SELECT * FROM sms_alerts').all(),
  };
}

function background() {
  const tasks = [];
  return {
    ctx: { waitUntil(promise) { tasks.push(promise); } },
    flush: () => Promise.all(tasks),
  };
}

function formRequest(form = 'volunteer', fields = {}, headers = {}) {
  const body = new URLSearchParams({ 'form-name': form, website: '', ...forms[form], ...fields });
  return new Request(`${ORIGIN}/api/forms`, {
    method: 'POST', body,
    headers: { Origin: ORIGIN, 'CF-Connecting-IP': '192.0.2.10', 'Sec-Fetch-Site': 'same-origin', ...headers },
  });
}

function projectRequest(fields = {}, headers = {}) {
  const body = new URLSearchParams({
    name: 'Ada Lovelace', email: 'Ada@Example.test', title: 'Notes <b>',
    link: 'https://example.test/engine', description: 'A short note about the project.',
    screenshot: 'https://example.test/engine.png', social: '@ada', consent: 'yes', website: '',
    ...fields,
  });
  return new Request(`${ORIGIN}/api/projects`, {
    method: 'POST', body,
    headers: {
      Origin: ORIGIN, 'Content-Type': 'application/x-www-form-urlencoded',
      'CF-Connecting-IP': '192.0.2.30', 'Sec-Fetch-Site': 'same-origin', ...headers,
    },
  });
}

function captureErrors(t) {
  const lines = [];
  const original = console.error;
  console.error = (...args) => { lines.push(args.map((part) => String(part)).join(' ')); };
  t.after(() => { console.error = original; });
  return lines;
}

function twilioParams(call) {
  return new URLSearchParams(call.init.body);
}

function assertNoPersonalData(body) {
  assert.equal(body.includes('Unique Submitter'), false);
  assert.equal(body.includes('person@example.test'), false);
  assert.equal(body.includes('UNIQUE-BODY-7f3a'), false);
  assert.equal(body.includes('Ada Lovelace'), false);
  assert.equal(body.includes('Ada@Example.test'), false);
  assert.equal(body.includes('example.test/engine'), false);
  assert.equal(body.includes(TO), false);
  assert.equal(body.includes(FROM), false);
  assert.equal(body.includes(TOKEN), false);
}

function assertTwilioCall(call, message, { from = FROM, service = null } = {}) {
  assert.equal(call.url, `https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages.json`);
  assert.equal(call.init.method, 'POST');
  assert.equal(call.init.redirect, 'error');
  assert.equal(call.init.headers.Authorization, `Basic ${btoa(`${SID}:${TOKEN}`)}`);
  assert.match(call.init.headers['Content-Type'], /^application\/x-www-form-urlencoded/);
  assert.equal(call.url.includes(TOKEN), false);
  assert.equal(call.url.includes(TO), false);
  const params = twilioParams(call);
  assert.equal(params.get('To'), TO);
  assert.equal(params.get('Body'), message);
  assert.equal(params.get('From'), from);
  assert.equal(params.get('MessagingServiceSid'), service);
  assertNoPersonalData(params.get('Body'));
}

test.describe('sms alerts', { concurrency: false }, () => {
  test('a saved form texts Twilio once and keeps personal data out of the message', async (t) => {
    const { env, saved, alerts } = setup(t);
    const bg = background();
    const calls = [];
    const fetcher = async (url, init) => { calls.push({ url, init }); return new Response('', { status: 201 }); };
    for (const form of Object.keys(forms)) {
      const response = await handleForm(formRequest(form, {}, { 'CF-Connecting-IP': `198.51.100.${Object.keys(forms).indexOf(form) + 1}` }), env, bg.ctx, NOW, fetcher);
      assert.equal(response.status, 201);
    }
    await bg.flush();
    assert.equal(saved().length, 4);
    assert.equal(calls.length, 4);
    for (const [index, form] of Object.keys(forms).entries()) {
      assertTwilioCall(calls[index], MESSAGES[form]);
      assert.equal(alerts()[index].kind, form);
    }
    const again = await handleForm(formRequest('volunteer', {}, { 'CF-Connecting-IP': '198.51.100.3' }), env, bg.ctx, NOW + 1, fetcher);
    assert.equal(again.status, 200);
    await bg.flush();
    assert.equal(calls.length, 4);
    assert.equal(alerts().length, 4);
  });

  test('a saved project texts the project wording, with a messaging service when that is the sender', async (t) => {
    const { env, projects } = setup(t, { overrides: { TWILIO_FROM_NUMBER: '', TWILIO_MESSAGING_SERVICE_SID: SERVICE } });
    const bg = background();
    const calls = [];
    const fetcher = async (url, init) => { calls.push({ url, init }); return new Response('', { status: 201 }); };
    const response = await handleProject(projectRequest(), env, NOW, fetcher, bg.ctx);
    assert.equal(response.status, 201);
    assert.match(await response.text(), /status pending/);
    await bg.flush();
    assert.equal(projects().length, 1);
    assert.equal(calls.length, 1);
    assertTwilioCall(calls[0], MESSAGES.project, { from: null, service: SERVICE });
    const both = setup(t, { overrides: { TWILIO_MESSAGING_SERVICE_SID: SERVICE } });
    const second = background();
    const more = [];
    const fetcherBoth = async (url, init) => { more.push({ url, init }); return new Response('', { status: 201 }); };
    assert.equal((await handleProject(projectRequest(), both.env, NOW, fetcherBoth, second.ctx)).status, 201);
    await second.flush();
    assertTwilioCall(more[0], MESSAGES.project, { from: FROM, service: SERVICE });
  });

  test('rejected and duplicate submissions do not text', async (t) => {
    const { env, saved, alerts } = setup(t);
    const bg = background();
    const calls = [];
    const fetcher = async (url, init) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ success: false }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    };
    assert.equal((await handleForm(formRequest('volunteer', { website: 'https://spam.example.test' }), env, bg.ctx, NOW, fetcher)).status, 400);
    assert.equal((await handleForm(formRequest('volunteer', { name: '' }), env, bg.ctx, NOW, fetcher)).status, 400);
    assert.equal((await handleForm(formRequest('volunteer', {}, { Origin: 'https://evil.example.test', 'Sec-Fetch-Site': 'cross-site' }), env, bg.ctx, NOW, fetcher)).status, 403);
    assert.equal((await handleForm(formRequest('ask', {}, { 'Content-Type': 'application/json' }), env, bg.ctx, NOW, fetcher)).status, 415);
    const turnstileEnv = { ...env, TURNSTILE_SECRET_KEY: 'real-turnstile-secret-not-the-test-key' };
    const turnstile = await handleForm(formRequest('volunteer', { 'cf-turnstile-response': 'bad-token', email: 'turnstile@example.test' }), turnstileEnv, bg.ctx, NOW, fetcher);
    assert.equal(turnstile.status, 400);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    for (let i = 0; i < 5; i++) {
      const response = await handleForm(formRequest('volunteer', { message: `Wave ${i}`, email: `wave${i}@example.test` }), env, bg.ctx, NOW, fetcher);
      assert.equal(response.status, 201);
    }
    const limited = await handleForm(formRequest('volunteer', { message: 'Wave over', email: 'over@example.test' }), env, bg.ctx, NOW, fetcher);
    assert.equal(limited.status, 429);
    await bg.flush();
    assert.equal(calls.length, 6);
    assert.equal(saved().length, 5);
    assert.equal(alerts().length, 5);
    assert.equal(calls.slice(1).every((call) => call.url.includes('/Messages.json')), true);

    const projectCalls = [];
    const projectFetch = async (url, init) => { projectCalls.push({ url, init }); return new Response('', { status: 201 }); };
    assert.equal((await handleProject(projectRequest({ website: 'https://spam.example.test' }), env, NOW, projectFetch, bg.ctx)).status, 400);
    assert.equal((await handleProject(projectRequest({ description: 'x'.repeat(281) }), env, NOW, projectFetch, bg.ctx)).status, 400);
    assert.equal((await handleProject(projectRequest({}, { Origin: 'https://evil.example.test', 'Sec-Fetch-Site': 'cross-site' }), env, NOW, projectFetch, bg.ctx)).status, 403);
    const savedProject = await handleProject(projectRequest({ title: 'First' }), env, NOW, projectFetch, bg.ctx);
    assert.equal(savedProject.status, 201);
    const duplicate = await handleProject(projectRequest({ title: 'First' }), env, NOW + 1, projectFetch, bg.ctx);
    assert.equal(duplicate.status, 200);
    await bg.flush();
    assert.equal(projectCalls.length, 1);
  });

  test('missing or unusable Twilio settings skip the alert and still save the form', async (t) => {
    const cases = [
      {},
      { TWILIO_ACCOUNT_SID: '' },
      { TWILIO_AUTH_TOKEN: 'short' },
      { ALERT_SMS_TO: '5555550199' },
      { TWILIO_FROM_NUMBER: '' },
      { TWILIO_FROM_NUMBER: 'not-a-number', TWILIO_MESSAGING_SERVICE_SID: SERVICE },
      { TWILIO_ACCOUNT_SID: 'https://evil.example.test/AC' },
    ];
    for (const [index, overrides] of cases.entries()) {
      const base = {
        TWILIO_ACCOUNT_SID: undefined, TWILIO_AUTH_TOKEN: undefined,
        TWILIO_FROM_NUMBER: undefined, ALERT_SMS_TO: undefined,
        TWILIO_MESSAGING_SERVICE_SID: undefined,
      };
      const { env, saved } = setup(t, { overrides: { ...base, ...overrides } });
      const bg = background();
      const response = await handleForm(
        formRequest('newsletter', { email: `missing${index}@example.test` }),
        env, bg.ctx, NOW,
        async () => { throw new Error('Twilio must not be called'); },
      );
      assert.equal(response.status, 201);
      await bg.flush();
      assert.equal(saved().length, 1);
    }
    const trimmed = setup(t, { overrides: { ALERT_SMS_TO: ' +15555550199 ', TWILIO_ACCOUNT_SID: ` ${SID} ` } });
    const bg = background();
    const calls = [];
    assert.equal((await handleForm(formRequest('ask', { message: 'Trimmed config' }), trimmed.env, bg.ctx, NOW, async (url, init) => {
      calls.push({ url, init }); return new Response('', { status: 201 });
    })).status, 201);
    await bg.flush();
    assert.equal(calls.length, 1);
    assert.equal(twilioParams(calls[0]).get('To'), TO);
  });

  test('a Twilio error or a missing alert table does not fail the saved submission', { timeout: 8000 }, async (t) => {
    const { env, saved, alerts } = setup(t);
    const lines = captureErrors(t);
    const bg = background();
    let settled = false;
    let release;
    const gate = new Promise((resolve) => { release = resolve; });
    const response = await handleForm(formRequest('volunteer', { email: 'slow@example.test', message: 'Do not text this' }), env, bg.ctx, NOW, async () => {
      await gate;
      settled = true;
      return new Response(`{"to":"${TO}","token":"${TOKEN}"}`, { status: 500 });
    });
    assert.equal(response.status, 201);
    assert.equal(settled, false);
    assert.match(await response.text(), /submission is saved/);
    release();
    await bg.flush();
    assert.equal(settled, true);
    assert.equal(saved().length, 1);
    assert.equal(alerts().length, 0);
    assert.deepEqual(lines, ['sms alert failed 500']);

    const thrown = setup(t);
    const throwBg = background();
    const thrownLines = [];
    const original = console.error;
    console.error = (...args) => { thrownLines.push(args.map((part) => String(part)).join(' ')); };
    try {
      const failed = await handleForm(formRequest('job', { email: 'jobs@example.test' }, { 'CF-Connecting-IP': '192.0.2.11' }), thrown.env, throwBg.ctx, NOW, async () => {
        throw new Error(`network down ${TO} ${TOKEN} jobs@example.test`);
      });
      assert.equal(failed.status, 201);
      await throwBg.flush();
    } finally {
      console.error = original;
    }
    assert.equal(thrown.saved().length, 1);
    assert.equal(thrown.alerts().length, 0);
    assert.deepEqual(thrownLines, ['sms alert failed']);

    const legacy = setup(t, { files: ['0001_forms.sql'] });
    const legacyBg = background();
    const legacyResponse = await handleForm(formRequest('ask', { message: 'Before migration' }), legacy.env, legacyBg.ctx, NOW, async () => {
      throw new Error('Twilio must not be called without the alert table');
    });
    assert.equal(legacyResponse.status, 201);
    await legacyBg.flush();
    assert.equal(legacy.saved().length, 1);
    assert.equal(lines.at(-1), 'sms alert failed');
  });

  test('the shared hourly cap stops a flood and a failed send does not use a slot', async (t) => {
    const { env, saved, projects, alerts } = setup(t);
    const bg = background();
    const calls = [];
    let failNext = true;
    const fetcher = async (url, init) => {
      calls.push({ url, init });
      if (failNext) { failNext = false; return new Response('no', { status: 503 }); }
      return new Response('', { status: 201 });
    };
    const lines = captureErrors(t);
    const first = await handleForm(formRequest('volunteer', { email: 'fail@example.test', message: 'first' }, { 'CF-Connecting-IP': '203.0.113.1' }), env, bg.ctx, NOW, fetcher);
    assert.equal(first.status, 201);
    await bg.flush();
    assert.equal(alerts().length, 0);
    assert.deepEqual(lines, ['sms alert failed 503']);

    for (let i = 0; i < MAX_SMS_ALERTS_PER_HOUR; i++) {
      const response = await handleForm(
        formRequest('volunteer', { email: `cap${i}@example.test`, message: `cap ${i}` }, { 'CF-Connecting-IP': `203.0.113.${i + 2}` }),
        env, bg.ctx, NOW, fetcher,
      );
      assert.equal(response.status, 201);
    }
    await bg.flush();
    assert.equal(calls.length, 1 + MAX_SMS_ALERTS_PER_HOUR);
    assert.equal(alerts().length, MAX_SMS_ALERTS_PER_HOUR);

    const extra = await handleForm(formRequest('ask', { message: 'over the cap' }, { 'CF-Connecting-IP': '203.0.113.40' }), env, bg.ctx, NOW + 30, fetcher);
    assert.equal(extra.status, 201);
    const project = await handleProject(projectRequest({ title: 'Also capped', email: 'project@example.test' }), env, NOW + 31, fetcher, bg.ctx);
    assert.equal(project.status, 201);
    const stillCapped = await handleForm(formRequest('newsletter', { email: 'still@example.test' }, { 'CF-Connecting-IP': '203.0.113.41' }), env, bg.ctx, NOW + HOUR - 1, fetcher);
    assert.equal(stillCapped.status, 201);
    await bg.flush();
    assert.equal(calls.length, 1 + MAX_SMS_ALERTS_PER_HOUR);
    assert.equal(saved().length, 3 + MAX_SMS_ALERTS_PER_HOUR);
    assert.equal(projects().length, 1);

    const later = await handleForm(formRequest('newsletter', { email: 'later@example.test' }, { 'CF-Connecting-IP': '203.0.113.42' }), env, bg.ctx, NOW + HOUR, fetcher);
    assert.equal(later.status, 201);
    await bg.flush();
    assert.equal(calls.length, 2 + MAX_SMS_ALERTS_PER_HOUR);
    assert.equal(alerts().length, 1);
    assert.equal(twilioParams(calls.at(-1)).get('Body'), MESSAGES.newsletter);
  });

  test('the pages entry passes the request context into both submission handlers', () => {
    const source = readFileSync(new URL('../worker/app.mjs', import.meta.url), 'utf8');
    assert.match(source, /handleForm\(request, env, ctx, Date\.now\(\), fetch\)/);
    assert.match(source, /handleProject\(request, env, Date\.now\(\), fetch, ctx\)/);
    assert.equal(source.includes('const { waitUntil'), false);
  });
});
