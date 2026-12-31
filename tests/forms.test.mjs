import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../worker/app.mjs';
import { handleForm, handleTimingToken, deliverNotification, maintainForms, validateForm, generateTimingToken, verifyTimingToken } from '../worker/forms.mjs';

// Match the Worker's MAX_BODY_BYTES constant (not exported to avoid Workers runtime errors)
const MAX_BODY_BYTES = 64 * 1024;

// Tests exercise real SQLite statements in memory, not a deployed D1 service.
// No outbound network, mail, real credentials, or persistent data are used.
globalThis.fetch = async () => { throw new Error('Outbound network is forbidden in form tests'); };
const NOW = Date.UTC(2026, 9, 30, 2, 0);
const ORIGIN = 'https://forms.example.test';
const valid = {
  ask: { name: 'Test Person', email: 'person@example.test', topic: 'question', message: 'A test question' },
  job: { company: 'Test Company', title: 'Developer', location: 'Remote', url: 'https://example.test/jobs/1', description: 'A test role', email: 'person@example.test' },
  volunteer: { name: 'Test Person', email: 'person@example.test', role: 'Greeter', message: '' },
  newsletter: { email: 'person@example.test', consent: 'yes' },
};

function setup(t, overrides = {}) {
  const sql = new DatabaseSync(':memory:');
  sql.exec(readFileSync(new URL('../worker/migrations/0001_forms.sql', import.meta.url), 'utf8'));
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
  return { sql, env, rows: () => sql.prepare('SELECT * FROM form_submissions').all() };
}

function request(form = 'ask', fields = {}, headers = {}) {
  const body = new URLSearchParams({ 'form-name': form, website: '', ...valid[form], ...fields });
  return new Request(`${ORIGIN}/api/forms`, { method: 'POST', body,
    headers: { Origin: ORIGIN, 'CF-Connecting-IP': '192.0.2.10', 'Sec-Fetch-Site': 'same-origin', ...headers } });
}

for (const form of Object.keys(valid)) {
  test(`${form}: no-JS POST is acknowledged only after durable insertion`, async t => {
    const { env, rows } = setup(t);
    const response = await handleForm(request(form), env, {}, NOW);
    assert.equal(response.status, 201);
    assert.equal(rows().length, 1);
    assert.equal(rows()[0].form_name, form);
    assert.equal(rows()[0].notification_state, 'manual');
    assert.equal(rows()[0].expires_at, NOW + 30 * 86_400_000);
    assert.match(rows()[0].client_hash, /^[a-f0-9]{64}$/);
    assert.ok(!JSON.stringify(rows()).includes('192.0.2.10'));
    assert.match(response.headers.get('Cache-Control'), /no-store/);
    assert.match(response.headers.get('Content-Security-Policy'), /frame-ancestors 'none'/);
    const html = await response.text();
    assert.ok(!html.includes('person@example.test'));
    if (form === 'newsletter') assert.match(html, /does not yet confirm an active mailing-list subscription/);
    else assert.match(html, /not email delivery/);
  });
}

test('disabled/missing configuration fails closed without persistence', async t => {
  for (const override of [
    { FORMS_ENABLED: 'false' }, { FORMS_DB: undefined }, { FORM_RATE_LIMIT_SECRET: 'short' },
    { FORM_ALLOWED_ORIGINS: '' }, { FORM_ALLOWED_ORIGINS: '*' }, { FORM_ALLOWED_ORIGINS: `${ORIGIN}/` },
    { FORM_RETENTION_DAYS: '0' }, { FORM_RETENTION_DAYS: '91' }, { FORM_NOTIFICATION_MODE: 'unconfigured' },
    { FORM_NOTIFICATION_MODE: 'webhook' },
  ]) {
    const { env, rows } = setup(t, override);
    assert.equal((await handleForm(request(), env, {}, NOW)).status, 503);
    assert.equal(rows().length, 0);
  }
});

test('only POST and matching configured origins are accepted', async t => {
  const { env, rows } = setup(t);
  const get = await handleForm(new Request(`${ORIGIN}/api/forms`), env);
  assert.equal(get.status, 405);
  assert.equal(get.headers.get('Allow'), 'POST');
  for (const headers of [{ Origin: 'https://evil.example.test' }, { Origin: 'null' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
    assert.equal((await handleForm(request('ask', {}, headers), env, {}, NOW)).status, 403);
  }
  assert.equal((await handleForm(request(), { ...env, FORM_ALLOWED_ORIGINS: 'https://another.example.test' }, {}, NOW)).status, 403);
  const noOrigin = request(); noOrigin.headers.delete('Origin');
  assert.equal((await handleForm(noOrigin, env, {}, NOW)).status, 403);
  const legacy = request(); legacy.headers.delete('Origin'); legacy.headers.set('Referer', `${ORIGIN}/ask`);
  assert.equal((await handleForm(legacy, env, {}, NOW)).status, 201);
  assert.equal(rows().length, 1);
});

test('missing/invalid Cloudflare IP, unsupported encodings and oversized bodies are rejected', async t => {
  const { env, rows } = setup(t);
  const missingIp = request(); missingIp.headers.delete('CF-Connecting-IP');
  assert.equal((await handleForm(missingIp, env, {}, NOW)).status, 503);
  assert.equal((await handleForm(request('ask', {}, { 'CF-Connecting-IP': 'untrusted, proxy' }), env, {}, NOW)).status, 503);
  for (const type of ['application/json', 'multipart/form-data; boundary=x', 'text/plain']) {
    assert.equal((await handleForm(request('ask', {}, { 'Content-Type': type }), env, {}, NOW)).status, 415);
  }
  assert.equal((await handleForm(request('ask', {}, { 'Content-Length': String(MAX_BODY_BYTES + 1) }), env, {}, NOW)).status, 413);
  assert.equal((await handleForm(request('ask', { message: 'x'.repeat(MAX_BODY_BYTES + 1) }), env, {}, NOW)).status, 413);
  const streamed = new Request(`${ORIGIN}/api/forms`, {
    method: 'POST', duplex: 'half', body: new ReadableStream({ start(c) { c.enqueue(new Uint8Array(MAX_BODY_BYTES)); c.enqueue(new Uint8Array(1)); c.close(); } }),
    headers: { Origin: ORIGIN, 'CF-Connecting-IP': '192.0.2.10', 'Content-Type': 'application/x-www-form-urlencoded' },
  });
  assert.equal((await handleForm(streamed, env, {}, NOW)).status, 413);
  assert.equal(rows().length, 0);
});

test('server validates required fields, enums, consent, duplicate/unknown fields', async t => {
  const { env, rows } = setup(t);
  for (const [form, fields] of [
    ['ask', { name: '' }], ['ask', { name: 'x'.repeat(81) }], ['ask', { email: 'not-an-email' }],
    ['ask', { email: 'a@example.test\r\nBcc: other@example.test' }], ['ask', { topic: 'invented' }],
    ['ask', { extra: 'not-allowed' }], ['ask', { message: 'bad\u0000value' }],
    ['job', { url: 'javascript:alert(1)' }], ['job', { url: 'http://example.test' }],
    ['job', { url: 'https://user:password@example.test' }], ['job', { description: 'x'.repeat(601) }],
    ['volunteer', { role: 'invented' }], ['newsletter', { consent: '' }], ['newsletter', { consent: 'no' }],
  ]) {
    assert.equal((await handleForm(request(form, fields), env, {}, NOW)).status, 400, `${form}: ${JSON.stringify(fields).slice(0, 90)}`);
  }
  const repeated = request(); const body = `${await repeated.text()}&email=other%40example.test`;
  assert.equal((await handleForm(new Request(repeated.url, { method: 'POST', headers: repeated.headers, body }), env, {}, NOW)).status, 400);
  assert.equal((await handleForm(request('constructor'), env, {}, NOW)).status, 400);
  assert.equal(rows().length, 0);
});

test('honeypot field triggers silent success without saving', async t => {
  const { env, rows } = setup(t);
  const response = await handleForm(request('ask', { website: 'bot-filled' }), env, {}, NOW);
  assert.equal(response.status, 201);
  assert.equal(rows().length, 0);
  const html = await response.text();
  assert.match(html, /Your submission is saved/);
});

test('identical retries do not duplicate saved rows or consume quota', async t => {
  const { env, rows } = setup(t);
  assert.equal((await handleForm(request(), env, {}, NOW)).status, 201);
  assert.equal((await handleForm(request(), env, {}, NOW + 1000)).status, 200);
  assert.equal(rows().length, 1);
  for (let i = 1; i < 5; i++) assert.equal((await handleForm(request('ask', { message: `Different ${i}` }), env, {}, NOW + i)).status, 201);
  const limited = await handleForm(request('ask', { message: 'Sixth' }), env, {}, NOW + 10);
  assert.equal(limited.status, 429); assert.equal(limited.headers.get('Retry-After'), '600');
  assert.equal(rows().length, 5);
  assert.equal((await handleForm(request(), env, {}, NOW + 1000)).status, 200);
  assert.equal((await handleForm(request('ask', { message: 'After window' }), env, {}, NOW + 601_000)).status, 201);
});

test('atomic insert enforces global daily quota', async t => {
  const { env, sql, rows } = setup(t);
  const seed = sql.prepare("INSERT INTO form_submissions(id,form_name,fields_json,created_at,expires_at,client_hash,dedupe_hash,notification_state) VALUES(?, 'ask', '{}', ?, ?, ?, ?, 'manual')");
  for (let i = 0; i < 1000; i++) seed.run(`seed-${i}`, NOW, NOW + 86_400_000, `hash-${i}`, `dedupe-${i}`);
  assert.equal((await handleForm(request(), env, {}, NOW)).status, 429);
  assert.equal(rows().length, 1000);
});

test('rolling deduplication spans ten-minute and midnight boundaries', async t => {
  for (const boundary of [NOW + 600_000, Date.UTC(2026, 9, 31)]) {
    const { env, rows } = setup(t);
    assert.equal((await handleForm(request(), env, {}, boundary - 1)).status, 201);
    assert.equal((await handleForm(request(), env, {}, boundary + 1)).status, 200);
    assert.equal(rows().length, 1);
    assert.equal((await handleForm(request(), env, {}, boundary + 601_000)).status, 201);
    assert.equal(rows().length, 2);
  }
});

test('concurrent identical submissions are stored only once', async t => {
  const { env, rows } = setup(t);
  const responses = await Promise.all(Array.from({ length: 4 }, () => handleForm(request(), env, {}, NOW)));
  assert.equal(rows().length, 1);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 200, 200, 201]);
});

test('per-client daily quota survives separate short windows', async t => {
  const { env, rows } = setup(t);
  for (let i = 0; i < 20; i++) {
    const at = NOW + Math.floor(i / 5) * 601_000;
    assert.equal((await handleForm(request('ask', { message: `Daily item ${i}` }), env, {}, at)).status, 201);
  }
  assert.equal((await handleForm(request('ask', { message: 'Daily limit' }), env, {}, NOW + 4 * 601_000)).status, 429);
  assert.equal(rows().length, 20);
});

test('rolling per-client quota spans midnight while daily hashes rotate', async t => {
  const { env, rows } = setup(t);
  const midnight = Date.UTC(2026, 9, 31);
  for (let i = 0; i < 5; i++) assert.equal((await handleForm(request('ask', { message: `Before midnight ${i}` }), env, {}, midnight - 1)).status, 201);
  assert.equal((await handleForm(request('ask', { message: 'After midnight' }), env, {}, midnight + 1)).status, 429);
  assert.equal(rows().length, 5);
});

test('allowed Unicode message length fits URL-encoded body limit', async t => {
  const { env, rows } = setup(t);
  const response = await handleForm(request('ask', { message: '語'.repeat(4000) }), env, {}, NOW);
  assert.equal(response.status, 201);
  assert.equal(JSON.parse(rows()[0].fields_json).message.length, 4000);
});

test('storage errors never show a saved receipt; SQL-like input remains inert data', async t => {
  const { env, rows } = setup(t);
  const broken = { ...env, FORMS_DB: { prepare() { throw new Error('private service details'); } } };
  const failure = await handleForm(request(), broken, {}, NOW);
  assert.equal(failure.status, 503);
  assert.ok(!(await failure.text()).includes('private service details'));
  const payload = "Robert'); DROP TABLE form_submissions;-- <script>alert(1)</script>";
  const response = await handleForm(request('ask', { name: payload }), env, {}, NOW);
  assert.equal(response.status, 201); assert.equal(rows().length, 1);
  assert.equal(JSON.parse(rows()[0].fields_json).name, payload);
  assert.ok(!(await response.text()).includes('<script>'));
});

function webhookEnv(env) {
  return { ...env, FORM_NOTIFICATION_MODE: 'webhook', FORM_NOTIFICATION_URL: 'https://notify.example.test/forms', FORM_NOTIFICATION_TOKEN: 'synthetic-webhook-token-for-tests-only-12345' };
}

test('notification retries are durable, leased, metadata-only and idempotently identified', async t => {
  const setupResult = setup(t); const env = webhookEnv(setupResult.env); const { rows } = setupResult;
  assert.equal((await handleForm(request(), env, {}, NOW)).status, 201);
  const id = rows()[0].id;
  const seen = [];
  const fail = async (url, options) => { seen.push({ url, options }); return new Response('not accepted', { status: 503 }); };
  assert.equal(await deliverNotification(env, id, NOW, fail), false);
  assert.equal(rows()[0].notification_state, 'pending'); assert.equal(rows()[0].notification_attempts, 1);
  assert.equal(await deliverNotification(env, id, NOW + 1, fail), false); assert.equal(seen.length, 1);
  await maintainForms(env, NOW + 60_000, async (url, options) => { seen.push({ url, options }); return new Response(null, { status: 204 }); });
  assert.equal(rows()[0].notification_state, 'sent'); assert.equal(rows()[0].notification_attempts, 2);
  assert.equal(seen[0].options.headers['Idempotency-Key'], seen[1].options.headers['Idempotency-Key']);
  assert.equal(seen[0].options.redirect, 'error');
  assert.ok(!seen[0].options.body.includes('person@example.test'));
  assert.ok(!seen[0].options.body.includes('A test question'));
  assert.equal(JSON.parse(seen[0].options.body).submissionId, id);
});

test('concurrent notification processors claim a row only once', async t => {
  const { env: base, rows } = setup(t); const env = webhookEnv(base);
  await handleForm(request(), env, {}, NOW);
  let sends = 0;
  const send = async () => { sends++; await Promise.resolve(); return new Response(null, { status: 204 }); };
  await Promise.all([deliverNotification(env, rows()[0].id, NOW, send), deliverNotification(env, rows()[0].id, NOW, send)]);
  assert.equal(sends, 1);
});

test('exhausted retries become failed and expired rows are purged', async t => {
  const { env: base, rows } = setup(t); const env = webhookEnv(base);
  await handleForm(request(), env, {}, NOW);
  for (let i = 0; i < 5; i++) await maintainForms(env, NOW + i * 3_600_000, async () => { throw new Error('fake delivery error'); });
  assert.equal(rows()[0].notification_state, 'failed'); assert.equal(rows()[0].notification_attempts, 5);
  let sends = 0; await maintainForms(env, NOW + 6 * 3_600_000, async () => { sends++; return new Response(null, { status: 204 }); });
  assert.equal(sends, 0);
  await maintainForms(env, NOW + 31 * 86_400_000); assert.equal(rows().length, 0);
});

test('expired delivery leases recover after a simulated interrupted sender', async t => {
  const { env: base, rows, sql } = setup(t); const env = webhookEnv(base);
  await handleForm(request(), env, {}, NOW);
  sql.prepare("UPDATE form_submissions SET notification_state = 'sending', notification_attempts = 1, lease_until = ?").run(NOW + 60_000);
  let sends = 0;
  const send = async () => { sends++; return new Response(null, { status: 204 }); };
  await maintainForms(env, NOW + 59_000, send); assert.equal(sends, 0);
  await maintainForms(env, NOW + 60_001, send); assert.equal(sends, 1);
  assert.equal(rows()[0].notification_state, 'sent'); assert.equal(rows()[0].notification_attempts, 2);
});

test('unconfigured notifications never make network requests; routing preserves assets', async t => {
  const { env, rows } = setup(t);
  await handleForm(request(), env, {}, NOW);
  assert.equal(await deliverNotification(env, rows()[0].id, NOW, () => { throw new Error('must not call'); }), false);
  let assetCalls = 0;
  env.ASSETS = { fetch() { assetCalls++; return new Response('asset'); } };
  assert.equal(await (await worker.fetch(new Request(`${ORIGIN}/events`), env, {})).text(), 'asset');
  assert.equal(assetCalls, 1);
  assert.equal((await worker.fetch(new Request(`${ORIGIN}/api/forms/`), env, {})).status, 405);
});

test('volunteer allowlist accepts Video and livestream and rejects Co-organizer', async t => {
  const { env, rows } = setup(t);
  const page = readFileSync(new URL('../src/pages/volunteer.astro', import.meta.url), 'utf8');
  assert.match(page, /name: 'Video and livestream'/);
  assert.doesNotMatch(page, /co-?organiz/i);
  const workerSource = readFileSync(new URL('../worker/forms.mjs', import.meta.url), 'utf8');
  assert.match(workerSource, /'Video and livestream'/);
  assert.doesNotMatch(workerSource, /co-?organiz/i);
  for (const role of ['Greeter', 'A/V helper', 'Speaker wrangler', 'Social and Slack', 'Video and livestream', 'not sure']) {
    const result = validateForm(new URLSearchParams({
      'form-name': 'volunteer', name: 'Test Person', email: 'person@example.test', role, message: '',
    }), true);
    assert.equal(result.fields?.role, role);
  }
  const retired = validateForm(new URLSearchParams({
    'form-name': 'volunteer', name: 'Test Person', email: 'person@example.test', role: 'Co-organizer', message: '',
  }), true);
  assert.equal(retired.error, 'Please choose one of the listed roles.');
  const saved = await handleForm(request('volunteer', { role: 'Video and livestream' }), env, {}, NOW);
  assert.equal(saved.status, 201);
  assert.equal(JSON.parse(rows()[0].fields_json).role, 'Video and livestream');
  const rejected = await handleForm(request('volunteer', { role: 'Co-organizer', email: 'other@example.test' }), env, {}, NOW);
  assert.equal(rejected.status, 400);
  assert.equal(rows().length, 1);
});

test('all four source forms use native POST, gated UI and no Netlify attributes', () => {
  for (const path of ['src/pages/ask.astro', 'src/pages/jobs.astro', 'src/pages/volunteer.astro', 'src/layouts/Base.astro']) {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.match(source, /method="POST" action="\/api\/forms"/);
    assert.match(source, /disabled=\{!formsEnabled\}/);
    assert.ok(!source.includes('data-netlify')); assert.ok(!source.includes('netlify-honeypot'));
  }
  assert.match(readFileSync(new URL('../src/pages/thanks.astro', import.meta.url), 'utf8'), /not a submission receipt/);
  for (const path of ['src/layouts/Base.astro', 'src/pages/ask.astro', 'src/pages/jobs.astro', 'src/pages/volunteer.astro', 'src/pages/share.astro', 'src/pages/work/index.astro', 'src/pages/work/me.astro']) {
    const source = readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
    assert.ok(!source.includes('Design preview'), path);
    assert.ok(!source.includes('data-preview-disabled'), path);
  }
});

test('turnstile siteverify accepts a real token and rejects a missing or failed token', async t => {
  const secret = 'real-turnstile-secret-not-the-test-key';
  const { env, rows } = setup(t, { TURNSTILE_SECRET_KEY: secret });
  let calls = 0;
  const okFetch = async (url, init) => {
    calls += 1;
    assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    const body = new URLSearchParams(init.body);
    assert.equal(body.get('secret'), secret);
    assert.equal(body.get('response'), 'token-from-widget');
    assert.equal(body.get('remoteip'), '192.0.2.10');
    return new Response(JSON.stringify({ success: true }), { status: 200 });
  };
  assert.equal((await handleForm(request('ask', { 'cf-turnstile-response': 'token-from-widget' }), env, {}, NOW, okFetch)).status, 201);
  assert.equal(calls, 1);
  assert.equal(rows().length, 1);
  assert.ok(!rows()[0].fields_json.includes('token-from-widget'));
  const failed = await handleForm(request('ask', { 'cf-turnstile-response': 'bad-token', message: 'Different question' }), env, {}, NOW, async () => new Response(JSON.stringify({ success: false }), { status: 200 }));
  assert.equal(failed.status, 400);
  const missing = await handleForm(request('ask', { message: 'Another question' }), env, {}, NOW, async () => { throw new Error('siteverify must not run without a token'); });
  assert.equal(missing.status, 400);
  assert.equal(rows().length, 1);
});

test('the official Turnstile testing secret does not call the network', async t => {
  const { env, rows } = setup(t, { TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' });
  const response = await handleForm(request('newsletter', { 'cf-turnstile-response': 'local-token', email: 'turnstile@example.test' }), env, {}, NOW, () => { throw new Error('network'); });
  assert.equal(response.status, 201);
  assert.equal(rows().length, 1);
});

test('timing token generation and verification', async t => {
  const secret = 'synthetic-test-key-not-a-real-secret-12345';
  const token = await generateTimingToken(secret, NOW);
  assert.match(token, /^[a-z0-9]+\.[a-f0-9]{16}$/);
  const result = await verifyTimingToken(secret, token, NOW + 5000);
  assert.equal(result.valid, true);
  assert.equal(result.elapsed, 5000);
  const badSig = await verifyTimingToken(secret, token.slice(0, -1) + 'x', NOW + 5000);
  assert.equal(badSig.valid, false);
  const wrongSecret = await verifyTimingToken('different-secret-different-secret-12345', token, NOW + 5000);
  assert.equal(wrongSecret.valid, false);
  const tooOld = await verifyTimingToken(secret, token, NOW + 25 * 60 * 60 * 1000);
  assert.equal(tooOld.valid, false);
});

test('timing token endpoint returns a valid token', async t => {
  const { env } = setup(t);
  const req = new Request(`${ORIGIN}/api/forms/token`, { method: 'GET' });
  const response = await handleTimingToken(req, env, NOW);
  assert.equal(response.status, 200);
  const data = await response.json();
  assert.match(data.token, /^[a-z0-9]+\.[a-f0-9]{16}$/);
  const verified = await verifyTimingToken(env.FORM_RATE_LIMIT_SECRET, data.token, NOW + 1000);
  assert.equal(verified.valid, true);
});

test('submission with timing token under 3 seconds is silently dropped', async t => {
  const { env, rows } = setup(t);
  const token = await generateTimingToken(env.FORM_RATE_LIMIT_SECRET, NOW);
  const response = await handleForm(request('ask', { _t: token }), env, {}, NOW + 2000);
  assert.equal(response.status, 201);
  assert.equal(rows().length, 0);
  const html = await response.text();
  assert.match(html, /Your submission is saved/);
});

test('submission with timing token over 3 seconds is accepted', async t => {
  const { env, rows } = setup(t);
  const token = await generateTimingToken(env.FORM_RATE_LIMIT_SECRET, NOW);
  const response = await handleForm(request('ask', { _t: token }), env, {}, NOW + 4000);
  assert.equal(response.status, 201);
  assert.equal(rows().length, 1);
});

test('submission without timing token is accepted (no-JS support)', async t => {
  const { env, rows } = setup(t);
  const response = await handleForm(request('ask'), env, {}, NOW);
  assert.equal(response.status, 201);
  assert.equal(rows().length, 1);
});

test('newsletter submissions are rate limited to 3 per IP per hour', async t => {
  const { env, rows } = setup(t);
  for (let i = 0; i < 3; i++) {
    const response = await handleForm(request('newsletter', { email: `person${i}@example.test` }), env, {}, NOW + i * 1000);
    assert.equal(response.status, 201);
  }
  assert.equal(rows().length, 3);
  const limited = await handleForm(request('newsletter', { email: 'person4@example.test' }), env, {}, NOW + 3000);
  assert.equal(limited.status, 201);
  assert.equal(rows().length, 3);
  const html = await limited.text();
  assert.match(html, /Your submission is saved/);
  const afterHour = await handleForm(request('newsletter', { email: 'person5@example.test' }), env, {}, NOW + 3601000);
  assert.equal(afterHour.status, 201);
  assert.equal(rows().length, 4);
});

test('other forms are not affected by newsletter hourly limit', async t => {
  const { env, rows } = setup(t);
  for (let i = 0; i < 4; i++) {
    const response = await handleForm(request('ask', { message: `Question ${i}` }), env, {}, NOW + i * 1000);
    assert.equal(response.status, 201);
  }
  assert.equal(rows().length, 4);
});
