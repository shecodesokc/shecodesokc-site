import test from 'node:test';
import assert from 'node:assert/strict';
import mailer from '../mailer/worker.mjs';

function post(body) {
  return new Request('https://shecodesokc-notify-mailer/send', { method: 'POST', body: JSON.stringify(body) });
}
const base = { from: { email: 'notifications@shecodesokc.com', name: 'SheCodesOKC Forms' }, to: [{ email: 'shandaokcwebdev@gmail.com' }], subject: 's', text: 't', html: '<p>t</p>' };

test('mailer sends owner notification', async () => {
  let sent = null;
  const res = await mailer.fetch(post(base), { EMAIL: { send: async (m) => { sent = m; return { messageId: 'id1' }; } } });
  assert.equal(res.status, 200);
  assert.deepEqual(sent.to, ['shandaokcwebdev@gmail.com']);
});

test('mailer refuses other recipients, cc/bcc, and other senders', async () => {
  const env = { EMAIL: { send: async () => { throw new Error('should not send'); } } };
  assert.equal((await mailer.fetch(post({ ...base, to: [{ email: 'other@example.com' }] }), env)).status, 403);
  assert.equal((await mailer.fetch(post({ ...base, bcc: ['other@example.com'] }), env)).status, 403);
  assert.equal((await mailer.fetch(post({ ...base, from: 'x@example.com' }), env)).status, 403);
  assert.equal((await mailer.fetch(new Request('https://x/', { method: 'GET' }), env)).status, 405);
});

test('mailer reports send failure without throwing', async () => {
  const res = await mailer.fetch(post(base), { EMAIL: { send: async () => { throw Object.assign(new Error('x'), { code: 'E_X' }); } } });
  assert.equal(res.status, 502);
});
