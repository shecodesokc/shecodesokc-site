import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readdirSync, readFileSync } from 'node:fs';
import { handleAccount } from '../worker/accounts.mjs';

const NOW = Date.UTC(2026, 11, 5, 15, 0);
const ORIGIN = 'http://127.0.0.1:8788';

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
    FORMS_DB: db,
    AUTH_PEPPER: 'synthetic-auth-pepper-not-a-real-secret',
    FORM_RATE_LIMIT_SECRET: 'synthetic-test-key-not-a-real-secret-12345',
    ADMIN_EMAILS: 'organizer@example.test',
    ...overrides,
  };
  return { sql, env };
}

function call(path, { method = 'POST', body, cookie, origin = ORIGIN, target = ORIGIN } = {}) {
  const headers = { Origin: origin, 'CF-Connecting-IP': '192.0.2.20', 'Sec-Fetch-Site': origin === target ? 'same-origin' : 'cross-site' };
  if (body) headers['Content-Type'] = 'application/json';
  if (cookie) headers.Cookie = cookie;
  return new Request(`${target}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
}

function sessionCookie(response) {
  const header = response.headers.get('Set-Cookie') || '';
  const match = header.match(/sc_session=([^;]+)/);
  return match ? `sc_session=${match[1]}` : '';
}

test('signup, sign-in, profile, public list, sign-out, and admin review', async (t) => {
  const { env, sql } = setup(t);
  sql.prepare(`INSERT INTO form_submissions (id, form_name, fields_json, created_at, expires_at, client_hash, dedupe_hash, notification_state)
    VALUES ('sub-1', 'ask', '{"name":"Ada","email":"ada@example.test","message":"Hello"}', ?, ?, 'hash', 'dedupe', 'manual')`).run(NOW, NOW + 86_400_000);

  const signup = await handleAccount(call('/api/auth/signup', { body: { email: 'Member@Example.test', password: 'long-password-1' } }), env, {}, NOW);
  assert.equal(signup.status, 201);
  const cookie = sessionCookie(signup);
  assert.match(signup.headers.get('Set-Cookie'), /HttpOnly/);
  assert.match(signup.headers.get('Set-Cookie'), /SameSite=Lax/);
  assert.ok(!signup.headers.get('Set-Cookie').includes('Secure'));
  const user = sql.prepare('SELECT email, password_hash FROM users').get();
  assert.equal(user.email, 'member@example.test');
  assert.ok(!user.password_hash.includes('long-password-1'));
  const session = sql.prepare('SELECT token_hash FROM sessions').get();
  assert.ok(!cookie.includes(session.token_hash));

  const duplicate = await handleAccount(call('/api/auth/signup', { body: { email: 'member@example.test', password: 'another-password-2' } }), env, {}, NOW + 1);
  assert.equal(duplicate.status, 409);

  const sessionResponse = await handleAccount(call('/api/auth/session', { method: 'GET', cookie }), env, {}, NOW + 2);
  assert.deepEqual(await sessionResponse.json(), { user: { email: 'member@example.test' }, admin: false });

  const save = await handleAccount(call('/api/profiles/me', {
    method: 'PUT', cookie,
    body: { name: 'Local Member', headline: 'Community member', visible: true, work_style: 'hybrid', looking_for: 'A role\nnearby', skills: 'A & B', website: 'javascript:alert(1)' },
  }), env, {}, NOW + 3);
  assert.equal(save.status, 400);

  const saved = await handleAccount(call('/api/profiles/me', {
    method: 'PUT', cookie,
    body: { name: 'Local Member', headline: 'Community member', visible: true, work_style: 'hybrid', skills: 'SQL', website: 'https://example.test' },
  }), env, {}, NOW + 4);
  assert.equal(saved.status, 200);
  const listed = await handleAccount(call('/api/profiles', { method: 'GET' }), env, {}, NOW + 5);
  const { profiles } = await listed.json();
  assert.equal(profiles.length, 1);
  assert.equal(profiles[0].name, 'Local Member');
  assert.equal(profiles[0].website, 'https://example.test');

  const hidden = await handleAccount(call('/api/profiles/me', {
    method: 'PUT', cookie,
    body: { name: 'Local Member', headline: 'Community member', visible: false },
  }), env, {}, NOW + 6);
  assert.equal(hidden.status, 200);
  assert.equal((await (await handleAccount(call('/api/profiles', { method: 'GET' }), env, {}, NOW + 7)).json()).profiles.length, 0);

  const outsider = await handleAccount(call('/admin', { method: 'GET', cookie }), env, {}, NOW + 8);
  assert.equal(outsider.status, 403);

  const organizer = await handleAccount(call('/api/auth/signup', { body: { email: 'organizer@example.test', password: 'organizer-password' } }), env, {}, NOW + 9);
  const adminCookie = sessionCookie(organizer);
  assert.equal(sql.prepare('SELECT is_admin FROM users WHERE email = ?').get('organizer@example.test').is_admin, 0);
  const unconfirmed = await handleAccount(call('/admin', { method: 'GET', cookie: adminCookie }), env, {}, NOW + 9);
  assert.equal(unconfirmed.status, 403);
  sql.prepare('UPDATE users SET is_admin = 1 WHERE email = ?').run('organizer@example.test');
  const admin = await handleAccount(call('/admin', { method: 'GET', cookie: adminCookie }), env, {}, NOW + 10);
  assert.equal(admin.status, 200);
  const page = await admin.text();
  assert.match(page, /Ada/);
  assert.match(page, /ada@example\.test/);
  assert.ok(!page.includes(user.password_hash));

  const signout = await handleAccount(call('/api/auth/signout', { method: 'POST', cookie, body: {} }), env, {}, NOW + 11);
  assert.equal(signout.status, 200);
  assert.match(signout.headers.get('Set-Cookie'), /Max-Age=0/);
  const gone = await handleAccount(call('/api/auth/session', { method: 'GET', cookie }), env, {}, NOW + 12);
  assert.deepEqual(await gone.json(), { user: null, admin: false });

  const again = await handleAccount(call('/api/auth/signin', { body: { email: 'member@example.test', password: 'long-password-1' } }), env, {}, NOW + 13);
  assert.equal(again.status, 200);
  const wrong = await handleAccount(call('/api/auth/signin', { body: { email: 'member@example.test', password: 'wrong-password-1' } }), env, {}, NOW + 14);
  assert.equal(wrong.status, 401);
});

test('missing account secrets fail closed and short passwords are rejected', async (t) => {
  const { env } = setup(t, { AUTH_PEPPER: 'short' });
  assert.equal((await handleAccount(call('/api/profiles', { method: 'GET' }), env, {}, NOW)).status, 503);
  const ready = setup(t);
  const weak = await handleAccount(call('/api/auth/signup', { body: { email: 'person@example.test', password: 'short' } }), ready.env, {}, NOW);
  assert.equal(weak.status, 400);
  assert.equal(ready.sql.prepare('SELECT count(*) AS n FROM users').get().n, 0);
});

test('an admin flag outside the allowlist does not open admin', async (t) => {
  const { env, sql } = setup(t, { ADMIN_EMAILS: 'organizer@example.test' });
  const signup = await handleAccount(call('/api/auth/signup', { body: { email: 'person@example.test', password: 'long-password-1' } }), env, {}, NOW);
  sql.prepare('UPDATE users SET is_admin = 1 WHERE email = ?').run('person@example.test');
  const cookie = sessionCookie(signup);
  assert.equal((await handleAccount(call('/admin', { method: 'GET', cookie }), env, {}, NOW)).status, 403);
  const session = await handleAccount(call('/api/auth/session', { method: 'GET', cookie }), env, {}, NOW);
  assert.equal((await session.json()).admin, false);
});

test('cross-site account posts are rejected', async (t) => {
  const { env, sql } = setup(t);
  const request = call('/api/auth/signup', { body: { email: 'person@example.test', password: 'long-password-1' }, origin: 'https://evil.example.test' });
  assert.equal((await handleAccount(request, env, {}, NOW)).status, 403);
  assert.equal(sql.prepare('SELECT count(*) AS n FROM users').get().n, 0);
});
