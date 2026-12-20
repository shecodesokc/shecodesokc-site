import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../worker/app.mjs';
import { sha256 } from '../worker/newsletter.mjs';

function d1(db) {
  const wrap = (sql, args = []) => ({
    bind: (...a) => wrap(sql, a),
    first: async () => db.prepare(sql).get(...args) ?? null,
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    run: async () => { const r = db.prepare(sql).run(...args); return { success: true, meta: { changes: Number(r.changes) } }; },
  });
  return { prepare: (sql) => wrap(sql) };
}

function setup() {
  const db = new DatabaseSync(':memory:');
  for (const f of ['0001_forms.sql', '0002_accounts.sql', '0003_projects.sql', '0004_admin.sql', '0005_newsletter.sql']) {
    db.exec(readFileSync(new URL('../worker/migrations/' + f, import.meta.url), 'utf8'));
  }
  return db;
}

function fakeMailer() {
  const sent = [];
  return { sent, fetch: async (_url, init) => { sent.push(JSON.parse(init.body)); return Response.json({ ok: true }); } };
}

const SECRET = 's'.repeat(40);
function env(db, mailer, extra = {}) {
  return {
    FORMS_DB: d1(db), FORMS_ENABLED: 'true', FORM_ALLOWED_ORIGINS: 'https://shecodesokc.com', FORM_RATE_LIMIT_SECRET: SECRET,
    FORM_RETENTION_DAYS: '30', FORM_NOTIFICATION_MODE: 'manual', NEWSLETTER_MAILER: mailer, ADMIN_EMAILS: 'org@example.com',
    AUTH_PEPPER: 'p'.repeat(40), ...extra,
  };
}

function signup(email) {
  return new Request('https://shecodesokc.com/api/forms', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://shecodesokc.com', 'CF-Connecting-IP': '203.0.113.9' },
    body: new URLSearchParams({ 'form-name': 'newsletter', email, consent: 'yes' }).toString(),
  });
}

const ctx = { waitUntil() {} };

test('with confirmation off, signup is saved and nothing is emailed', async () => {
  const db = setup(); const mailer = fakeMailer();
  const res = await worker.fetch(signup('person@example.com'), env(db, mailer), ctx);
  assert.equal(res.status, 201);
  assert.match(await res.text(), /saved for organizer review/);
  assert.equal(mailer.sent.length, 0);
  assert.equal(db.prepare('SELECT count(*) AS n FROM newsletter_subscribers').get().n, 0);
});

test('double opt-in: signup emails a link, GET does not confirm, POST confirms, unsubscribe works', async () => {
  const db = setup(); const mailer = fakeMailer();
  const e = env(db, mailer, { NEWSLETTER_CONFIRM_ENABLED: 'true' });
  const res = await worker.fetch(signup('Person@Example.com'), e, ctx);
  assert.equal(res.status, 201);
  assert.match(await res.text(), /Check your inbox to confirm/);
  assert.equal(mailer.sent.length, 1);
  assert.equal(mailer.sent[0].to, 'person@example.com');
  assert.equal(mailer.sent[0].kind, 'confirm');
  const token = decodeURIComponent(mailer.sent[0].text.match(/token=([A-Za-z0-9_-]+)/)[1]);
  let row = db.prepare('SELECT * FROM newsletter_subscribers').get();
  assert.equal(row.status, 'pending');
  assert.equal(row.confirm_token_hash, await sha256(token));

  const g = await worker.fetch(new Request('https://shecodesokc.com/newsletter/confirm?token=' + token), e, ctx);
  assert.equal(g.status, 200);
  assert.equal(db.prepare('SELECT status FROM newsletter_subscribers').get().status, 'pending');

  const p = await worker.fetch(new Request('https://shecodesokc.com/newsletter/confirm', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'token=' + token }), e, ctx);
  assert.match(await p.text(), /You are subscribed/);
  row = db.prepare('SELECT * FROM newsletter_subscribers').get();
  assert.equal(row.status, 'confirmed');
  assert.ok(row.confirmed_at);

  // Reusing the link fails safely.
  const again = await worker.fetch(new Request('https://shecodesokc.com/newsletter/confirm', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'token=' + token }), e, ctx);
  assert.equal(again.status, 400);

  // Signing up again while confirmed sends nothing new.
  await worker.fetch(signup('person@example.com'), e, ctx);
  assert.equal(mailer.sent.length, 1);
});

test('one-click unsubscribe POST from a mail client works', async () => {
  const db = setup(); const mailer = fakeMailer();
  const e = env(db, mailer, { NEWSLETTER_CONFIRM_ENABLED: 'true' });
  const id = 'sub-1';
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(SECRET), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode('newsletter-unsubscribe:' + id)));
  const tok = Buffer.from(sig).toString('base64url');
  db.prepare("INSERT INTO newsletter_subscribers (id, email, status, unsubscribe_token_hash, created_at, updated_at, confirmed_at) VALUES (?, 'a@example.com', 'confirmed', ?, 1, 1, 1)").run(id, await sha256(tok));
  const r = await worker.fetch(new Request('https://shecodesokc.com/newsletter/unsubscribe?token=' + tok, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' }), e, ctx);
  assert.equal(r.status, 200);
  assert.equal(db.prepare('SELECT status FROM newsletter_subscribers').get().status, 'unsubscribed');
});

async function organizerSession(db) {
  db.prepare("INSERT INTO users (id, email, password_hash, created_at, is_admin) VALUES ('u1', 'org@example.com', 'x', 1, 1)").run();
  const token = 'T'.repeat(43);
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(await sha256(token), 'u1', 1, Date.now() + 1e9);
  return token;
}

function adminPost(token, fields) {
  return new Request('https://shecodesokc.com/admin/newsletter', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Origin: 'https://shecodesokc.com', Cookie: 'sc_session=' + token }, body: new URLSearchParams(fields).toString() });
}

test('admin newsletter page is organizers only', async () => {
  const db = setup(); const e = env(db, fakeMailer());
  const r = await worker.fetch(new Request('https://shecodesokc.com/admin/newsletter'), e, ctx);
  assert.equal(r.status, 401);
  db.prepare("INSERT INTO users (id, email, password_hash, created_at, is_admin) VALUES ('u2', 'member@example.com', 'x', 1, 0)").run();
  const token = 'M'.repeat(43);
  db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(await sha256(token), 'u2', 1, Date.now() + 1e9);
  const r2 = await worker.fetch(new Request('https://shecodesokc.com/admin/newsletter', { headers: { Cookie: 'sc_session=' + token } }), e, ctx);
  assert.equal(r2.status, 403);
});

test('test send goes to the organizer; live send is refused while disabled, and without a postal address', async () => {
  const db = setup(); const mailer = fakeMailer();
  const token = await organizerSession(db);
  db.prepare("INSERT INTO newsletter_subscribers (id, email, status, unsubscribe_token_hash, created_at, updated_at, confirmed_at) VALUES ('c1', 'reader@example.com', 'confirmed', 'h1', 1, 1, 1), ('p1', 'pending@example.com', 'pending', 'h2', 1, 1, NULL)").run();
  let e = env(db, mailer);
  let r = await worker.fetch(new Request('https://shecodesokc.com/admin/newsletter', { headers: { Cookie: 'sc_session=' + token } }), e, ctx);
  assert.equal(r.status, 200);
  assert.match(await r.text(), /Send test to me/);

  r = await worker.fetch(adminPost(token, { action: 'test', subject: 'December', body: 'Hello members' }), e, ctx);
  assert.match(await r.text(), /Test issue: 1 sent/);
  assert.equal(mailer.sent.length, 1);
  assert.equal(mailer.sent[0].to, 'org@example.com');
  assert.equal(mailer.sent[0].headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');

  r = await worker.fetch(adminPost(token, { action: 'live', subject: 'December', body: 'Hello', confirm_live: 'yes' }), e, ctx);
  assert.match(await r.text(), /switched off/);
  e = env(db, mailer, { NEWSLETTER_SEND_ENABLED: 'true' });
  r = await worker.fetch(adminPost(token, { action: 'live', subject: 'December', body: 'Hello', confirm_live: 'yes' }), e, ctx);
  assert.match(await r.text(), /postal address/);
  assert.equal(mailer.sent.length, 1);

  e = env(db, mailer, { NEWSLETTER_SEND_ENABLED: 'true', NEWSLETTER_POSTAL_ADDRESS: 'PO Box 1, Oklahoma City, OK 73102' });
  r = await worker.fetch(adminPost(token, { action: 'live', subject: 'December', body: 'Hello', confirm_live: 'yes' }), e, ctx);
  assert.match(await r.text(), /Issue sent: 1 delivered/);
  assert.equal(mailer.sent.length, 2);
  assert.equal(mailer.sent[1].to, 'reader@example.com');
  assert.match(mailer.sent[1].text, /PO Box 1/);
  // Same issue again: no duplicate delivery.
  await worker.fetch(adminPost(token, { action: 'live', subject: 'December', body: 'Hello', confirm_live: 'yes' }), e, ctx);
  assert.equal(mailer.sent.length, 2);
});
