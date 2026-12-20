import test from 'node:test';
import assert from 'node:assert/strict';
import { buildConfirmEmail, buildIssueEmail, isTestAddress, confirmLive, newsletterConfig } from '../worker/newsletter.mjs';
import mailer from '../newsletter-mailer/worker.mjs';

test('confirm email links to the site and has no tracking', () => {
  const m = buildConfirmEmail('https://shecodesokc.com/newsletter/confirm?token=abc');
  assert.match(m.subject, /confirm/i);
  assert.match(m.text, /newsletter\/confirm\?token=abc/);
  assert.doesNotMatch(m.html, /<img/i);
});

test('issue email carries unsubscribe link and optional postal address', () => {
  const m = buildIssueEmail({ postalAddress: '' }, { subject: 'Hi', body: 'Hello\n\nWorld', unsubUrl: 'https://shecodesokc.com/newsletter/unsubscribe?token=xyz', test: true });
  assert.equal(m.subject, '[Test] Hi');
  assert.match(m.text, /Unsubscribe: https:\/\/shecodesokc.com\/newsletter\/unsubscribe\?token=xyz/);
  assert.match(m.html, /<p>Hello<\/p>/);
  const withAddr = buildIssueEmail({ postalAddress: 'PO Box 1, Oklahoma City, OK' }, { subject: 'Hi', body: 'B', unsubUrl: 'u', test: false });
  assert.match(withAddr.text, /PO Box 1/);
});

test('issue body is escaped in HTML', () => {
  const m = buildIssueEmail({ postalAddress: '' }, { subject: 's', body: '<script>x</script>', unsubUrl: 'u', test: false });
  assert.doesNotMatch(m.html, /<script>/);
});

test('only owner test addresses count as test addresses', () => {
  assert.equal(isTestAddress('shandaokcwebdev+nltest@gmail.com'), true);
  assert.equal(isTestAddress('Shandaokcwebdev@gmail.com'), true);
  assert.equal(isTestAddress('someone@example.com'), false);
  assert.equal(isTestAddress('shandaokcwebdev+x@example.com'), false);
});

test('confirm is off unless flag, mailer and secret exist', () => {
  const base = { FORM_RATE_LIMIT_SECRET: 'x'.repeat(32), NEWSLETTER_MAILER: { fetch() {} }, FORMS_DB: { prepare() {} } };
  assert.equal(confirmLive(base), false);
  assert.equal(confirmLive({ ...base, NEWSLETTER_CONFIRM_ENABLED: 'true' }), true);
  assert.equal(confirmLive({ ...base, NEWSLETTER_CONFIRM_ENABLED: 'true', NEWSLETTER_MAILER: undefined }), false);
  assert.equal(newsletterConfig({}).sendEnabled, false);
});

function req(body) {
  return new Request('https://newsletter-mailer/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
}

test('mailer refuses other senders, issues, and non-owner confirmations while gated', async () => {
  const sent = [];
  const env = { EMAIL: { send: async (m) => { sent.push(m); return { messageId: 'id' }; } }, ALLOW_PUBLIC_SIGNUP_EMAIL: 'false', ALLOW_SUBSCRIBER_ISSUES: 'false' };
  let r = await mailer.fetch(req({ kind: 'confirm', to: 'shandaokcwebdev+a@gmail.com', from: { email: 'other@shecodesokc.com' }, subject: 's' }), env);
  assert.equal(r.status, 403);
  r = await mailer.fetch(req({ kind: 'issue', to: 'shandaokcwebdev+a@gmail.com', from: { email: 'hello@shecodesokc.com' }, subject: 's' }), env);
  assert.equal(r.status, 403);
  r = await mailer.fetch(req({ kind: 'confirm', to: 'real@example.com', from: { email: 'hello@shecodesokc.com' }, subject: 's' }), env);
  assert.equal(r.status, 403);
  r = await mailer.fetch(req({ kind: 'confirm', to: 'shandaokcwebdev+a@gmail.com', from: { email: 'hello@shecodesokc.com' }, subject: 's' }), env);
  assert.equal(r.status, 200);
  r = await mailer.fetch(req({ kind: 'test', to: 'shandaokcwebdev+a@gmail.com', from: 'hello@shecodesokc.com', subject: 's', headers: { 'List-Unsubscribe': '<https://x>', 'X-Bad': 'y' } }), env);
  assert.equal(r.status, 200);
  assert.deepEqual(Object.keys(sent[1].headers), ['List-Unsubscribe']);
  assert.equal(sent.length, 2);
});

test('with public signup email on, confirmations reach any signup but tests and issues stay restricted', async () => {
  const sent = [];
  const env = { EMAIL: { send: async (m) => { sent.push(m); return { messageId: 'id' }; } }, ALLOW_PUBLIC_SIGNUP_EMAIL: 'true', ALLOW_SUBSCRIBER_ISSUES: 'false' };
  const post = (body) => mailer.fetch(new Request('https://newsletter-mailer/send', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), env);
  let r = await post({ kind: 'confirm', to: 'newperson@example.com', from: { email: 'hello@shecodesokc.com' }, subject: 's' });
  assert.equal(r.status, 200);
  r = await post({ kind: 'test', to: 'newperson@example.com', from: { email: 'hello@shecodesokc.com' }, subject: 's' });
  assert.equal(r.status, 403);
  r = await post({ kind: 'test', to: 'shandaokcwebdev+nltest@gmail.com', from: { email: 'hello@shecodesokc.com' }, subject: 's' });
  assert.equal(r.status, 200);
  r = await post({ kind: 'issue', to: 'newperson@example.com', from: { email: 'hello@shecodesokc.com' }, subject: 's' });
  assert.equal(r.status, 403);
  assert.deepEqual(sent.map((m) => Array.isArray(m.to) ? m.to[0].email : m.to), ['newperson@example.com', 'shandaokcwebdev+nltest@gmail.com']);
});
