import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import worker from '../worker/app.mjs';
import { maintainForms } from '../worker/forms.mjs';
import { handleAccount } from '../worker/accounts.mjs';
import { handleProject } from '../worker/projects.mjs';

const NOW = Date.UTC(2026, 11, 5, 16, 0);
const ORIGIN = 'https://forms.example.test';
const baseFields = {
  name: 'Ada Lovelace',
  email: 'Ada@Example.test',
  title: 'Notes <b>',
  link: 'https://example.test/engine',
  description: 'A short note about the project.',
  screenshot: 'https://example.test/engine.png',
  social: '@ada',
  consent: 'yes',
  website: '',
};

function setup(t, overrides = {}) {
  const sql = new DatabaseSync(':memory:');
  const migrations = new URL('../worker/migrations/', import.meta.url);
  for (const file of readdirSync(migrations).filter((name) => name.endsWith('.sql')).sort()) {
    sql.exec(readFileSync(new URL(file, migrations), 'utf8'));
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
    FORMS_ENABLED: 'true',
    FORMS_DB: db,
    FORM_ALLOWED_ORIGINS: ORIGIN,
    FORM_RATE_LIMIT_SECRET: 'synthetic-test-key-not-a-real-secret-12345',
    FORM_RETENTION_DAYS: '30',
    FORM_NOTIFICATION_MODE: 'manual',
    AUTH_PEPPER: 'synthetic-auth-pepper-not-a-real-secret',
    ADMIN_EMAILS: 'organizer@example.test',
    ...overrides,
  };
  return { sql, env };
}

function projectRequest(fields = {}, headers = {}) {
  const body = new URLSearchParams({ ...baseFields, ...fields });
  return new Request(`${ORIGIN}/api/projects`, {
    method: 'POST',
    body,
    headers: {
      Origin: ORIGIN,
      'Content-Type': 'application/x-www-form-urlencoded',
      'CF-Connecting-IP': '192.0.2.30',
      'Sec-Fetch-Site': 'same-origin',
      ...headers,
    },
  });
}

function accountCall(path, { method = 'POST', body, cookie, origin = ORIGIN, contentType = 'application/json' } = {}) {
  const headers = {
    Origin: origin,
    'CF-Connecting-IP': '192.0.2.31',
    'Sec-Fetch-Site': origin === ORIGIN ? 'same-origin' : 'cross-site',
  };
  if (cookie) headers.Cookie = cookie;
  let payload;
  if (body && contentType.includes('json')) {
    headers['Content-Type'] = 'application/json';
    payload = JSON.stringify(body);
  } else if (body) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    payload = new URLSearchParams(body);
  }
  return new Request(`${ORIGIN}${path}`, { method, headers, body: payload });
}

function sessionCookie(response) {
  const header = response.headers.get('Set-Cookie') || '';
  const match = header.match(/sc_session=([^;]+)/);
  return match ? `sc_session=${match[1]}` : '';
}

test('a project is stored pending and stays off the public site until review', async (t) => {
  const { env, sql } = setup(t);
  const saved = await handleProject(projectRequest(), env, {}, NOW);
  assert.equal(saved.status, 201);
  const receipt = await saved.text();
  assert.match(receipt, /status pending/);
  assert.match(receipt, /not published/);
  assert.ok(!receipt.includes('ada@example.test'));
  assert.ok(!receipt.includes('Notes <b>'));
  const row = sql.prepare('SELECT * FROM project_submissions').get();
  assert.equal(row.status, 'pending');
  assert.equal(row.email, 'ada@example.test');
  assert.equal(row.title, 'Notes <b>');
  assert.equal(row.project_url, 'https://example.test/engine');
  assert.equal(row.image_url, 'https://example.test/engine.png');
  assert.equal(row.social, '@ada');
  assert.equal(row.consent, 'yes');
  assert.equal(row.reviewed_at, null);
  assert.ok(!JSON.stringify(row).includes('192.0.2.30'));
  assert.equal(sql.prepare('SELECT count(*) AS n FROM form_submissions').get().n, 0);

  const listed = await worker.fetch(new Request(`${ORIGIN}/api/projects`), env, {});
  assert.equal(listed.status, 405);
  assert.ok(!(await listed.text()).includes('ada@example.test'));
  const profiles = await handleAccount(accountCall('/api/profiles', { method: 'GET' }), env, {}, NOW);
  assert.ok(!JSON.stringify(await profiles.json()).includes('ada@example.test'));

  const member = await handleAccount(accountCall('/api/auth/signup', { body: { email: 'member@example.test', password: 'long-password-1' } }), env, {}, NOW);
  const memberCookie = sessionCookie(member);
  const denied = await handleAccount(accountCall('/api/admin/projects', { body: { id: row.id, status: 'approved' }, cookie: memberCookie }), env, {}, NOW);
  assert.equal(denied.status, 403);
  assert.equal(sql.prepare('SELECT status FROM project_submissions').get().status, 'pending');

  const organizer = await handleAccount(accountCall('/api/auth/signup', { body: { email: 'organizer@example.test', password: 'organizer-password' } }), env, {}, NOW);
  const adminCookie = sessionCookie(organizer);
  const unconfirmed = await handleAccount(accountCall('/admin', { method: 'GET', cookie: adminCookie }), env, {}, NOW);
  assert.equal(unconfirmed.status, 403);
  sql.prepare('UPDATE users SET is_admin = 1 WHERE email = ?').run('organizer@example.test');
  const admin = await handleAccount(accountCall('/admin', { method: 'GET', cookie: adminCookie }), env, {}, NOW);
  const page = await admin.text();
  assert.equal(admin.status, 200);
  assert.equal(admin.headers.get('Referrer-Policy'), 'same-origin');
  assert.match(page, /ada@example\.test/);
  assert.match(page, /Notes &lt;b&gt;/);
  assert.ok(!page.includes('Notes <b>'));
  assert.match(page, /only for organizers/);
  assert.match(page, /does not post it/);

  const approved = await handleAccount(accountCall('/api/admin/projects', {
    body: { id: row.id, status: 'approved' },
    cookie: adminCookie,
    contentType: 'application/x-www-form-urlencoded',
  }), env, {}, NOW + 1);
  assert.equal(approved.status, 303);
  assert.equal(approved.headers.get('Location'), '/admin');
  assert.equal(sql.prepare('SELECT status, reviewed_at FROM project_submissions').get().status, 'approved');

  const rejected = await handleAccount(accountCall('/api/admin/projects', {
    body: { id: row.id, status: 'rejected' },
    cookie: adminCookie,
  }), env, {}, NOW + 2);
  assert.equal(rejected.status, 200);
  assert.equal((await rejected.json()).status, 'rejected');
  assert.equal(sql.prepare('SELECT status FROM project_submissions').get().status, 'rejected');
  assert.equal(sql.prepare('SELECT count(*) AS n FROM form_submissions').get().n, 0);
});

test('project validation, honeypot, dedupe, quota, and turnstile', async (t) => {
  const { env, sql } = setup(t);
  const missing = await handleProject(projectRequest({ consent: '' }), env, {}, NOW);
  assert.equal(missing.status, 400);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM project_submissions').get().n, 0);

  const long = await handleProject(projectRequest({ description: 'a'.repeat(281) }), env, {}, NOW);
  assert.equal(long.status, 400);
  assert.match(await long.text(), /280 characters/);

  const exact = await handleProject(projectRequest({ description: 'b'.repeat(280), title: 'Exact length' }), env, {}, NOW);
  assert.equal(exact.status, 201);
  assert.equal(sql.prepare('SELECT description FROM project_submissions').get().description.length, 280);

  for (const fields of [
    { email: 'not-an-email' },
    { link: 'http://example.test/engine' },
    { link: 'javascript:alert(1)' },
    { screenshot: 'http://example.test/shot.png' },
    { screenshot: 'javascript:alert(1)' },
    { social: 'https://example.test/ada' },
    { extra: 'no' },
  ]) {
    const response = await handleProject(projectRequest({ ...fields, title: `Bad ${Object.keys(fields)[0]}` }), env, {}, NOW);
    assert.equal(response.status, 400, JSON.stringify(fields));
  }
  assert.equal(sql.prepare('SELECT count(*) AS n FROM project_submissions').get().n, 1);

  const honeypot = await handleProject(projectRequest({ website: 'https://spam.example', title: 'Honeypot test' }), env, {}, NOW);
  assert.equal(honeypot.status, 201);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM project_submissions').get().n, 1);

  const optional = await handleProject(projectRequest({ title: 'No extras', screenshot: '', social: '' }), env, {}, NOW);
  assert.equal(optional.status, 201);
  const sparse = sql.prepare("SELECT image_url, social FROM project_submissions WHERE title = 'No extras'").get();
  assert.equal(sparse.image_url, null);
  assert.equal(sparse.social, null);

  const again = await handleProject(projectRequest({ title: 'No extras', screenshot: '', social: '' }), env, {}, NOW + 1);
  assert.equal(again.status, 200);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM project_submissions').get().n, 2);

  for (let i = 0; i < 3; i++) {
    const response = await handleProject(projectRequest({ title: `Quota ${i}`, description: `Note ${i}` }), env, {}, NOW + 2 + i);
    assert.equal(response.status, 201);
  }
  const limited = await handleProject(projectRequest({ title: 'Over quota', description: 'This one should wait.' }), env, {}, NOW + 10);
  assert.equal(limited.status, 429);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM project_submissions').get().n, 5);

  const cross = await handleProject(projectRequest({ title: 'Cross site' }, { Origin: 'https://evil.example.test', 'Sec-Fetch-Site': 'cross-site' }), env, {}, NOW);
  assert.equal(cross.status, 403);

  const turnedOff = setup(t, { FORMS_ENABLED: 'false' });
  assert.equal((await handleProject(projectRequest(), turnedOff.env, {}, NOW)).status, 503);
  assert.equal(turnedOff.sql.prepare('SELECT count(*) AS n FROM project_submissions').get().n, 0);
});

test('turnstile is required only when a secret is configured', async (t) => {
  const pass = setup(t, { TURNSTILE_SECRET_KEY: '1x0000000000000000000000000000000AA' });
  const accepted = await handleProject(projectRequest({ 'cf-turnstile-response': 'any-token' }), pass.env, {}, NOW, async () => { throw new Error('network'); });
  assert.equal(accepted.status, 201);
  const fail = setup(t, { TURNSTILE_SECRET_KEY: '2x0000000000000000000000000000000AA' });
  const rejected = await handleProject(projectRequest({ 'cf-turnstile-response': 'any-token' }), fail.env, {}, NOW);
  assert.equal(rejected.status, 400);
  const missing = await handleProject(projectRequest({ 'cf-turnstile-response': '' }), fail.env, {}, NOW);
  assert.equal(missing.status, 400);
});

test('project rows survive the form retention purge', async (t) => {
  const { env, sql } = setup(t);
  await handleProject(projectRequest(), env, {}, NOW);
  sql.prepare(`INSERT INTO form_submissions (id, form_name, fields_json, created_at, expires_at, client_hash, dedupe_hash, notification_state)
    VALUES ('old', 'ask', '{}', ?, ?, 'hash', 'dedupe', 'manual')`).run(NOW - 86_400_000, NOW - 1);
  await maintainForms(env, NOW);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM form_submissions').get().n, 0);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM project_submissions').get().n, 1);
});

test('the share page posts the private project fields without a preview banner', () => {
  const source = readFileSync(new URL('../src/pages/share.astro', import.meta.url), 'utf8');
  assert.match(source, /method="POST" action="\/api\/projects"/);
  assert.match(source, /name="email"/);
  assert.match(source, /name="link"/);
  assert.match(source, /name="screenshot"/);
  assert.match(source, /name="social"/);
  assert.match(source, /name="consent"/);
  assert.match(source, /maxlength="280"/);
  assert.match(source, /description-count/);
  assert.match(source, /box.value.length/);
  assert.match(source, /does not upload a file/);
  assert.match(source, /not shown on the site/);
  assert.ok(!source.includes('Design preview'));
  assert.ok(!source.includes('data-preview-disabled'));
  assert.ok(!source.includes('—'));
  const footer = readFileSync(new URL('../src/layouts/Base.astro', import.meta.url), 'utf8');
  assert.match(footer, /href="\/share"/);
});

test('a stranger cannot approve a project', async (t) => {
  const { env, sql } = setup(t);
  await handleProject(projectRequest(), env, {}, NOW);
  const id = sql.prepare('SELECT id FROM project_submissions').get().id;
  const anonymous = await handleAccount(accountCall('/api/admin/projects', { body: { id, status: 'approved' } }), env, {}, NOW);
  assert.equal(anonymous.status, 401);
  const missing = await handleAccount(accountCall('/api/auth/signup', { body: { email: 'organizer@example.test', password: 'organizer-password' } }), env, {}, NOW);
  const cookie = sessionCookie(missing);
  const unconfirmed = await handleAccount(accountCall('/api/admin/projects', { body: { id, status: 'approved' }, cookie }), env, {}, NOW);
  assert.equal(unconfirmed.status, 403);
  assert.equal(sql.prepare('SELECT status FROM project_submissions').get().status, 'pending');
  sql.prepare('UPDATE users SET is_admin = 1 WHERE email = ?').run('organizer@example.test');
  const absent = await handleAccount(accountCall('/api/admin/projects', { body: { id: '00000000-0000-4000-8000-000000000000', status: 'approved' }, cookie }), env, {}, NOW);
  assert.equal(absent.status, 404);
  assert.equal(sql.prepare('SELECT status FROM project_submissions').get().status, 'pending');
});
