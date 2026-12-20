import test from 'node:test';
import assert from 'node:assert/strict';
import { escapeHtml, formatChicagoTime, notifyConfig, sendNotification, queueNotification, DEFAULT_RECIPIENT } from '../worker/notify.mjs';

test('escapeHtml escapes all HTML special characters', () => {
  assert.equal(escapeHtml('<script>alert("XSS")</script>'), '&lt;script&gt;alert(&quot;XSS&quot;)&lt;/script&gt;');
  assert.equal(escapeHtml("it's a test"), "it&#39;s a test");
  assert.equal(escapeHtml('a & b'), 'a &amp; b');
  assert.equal(escapeHtml(null), '');
  assert.equal(escapeHtml(undefined), '');
  assert.equal(escapeHtml(123), '123');
});

test('formatChicagoTime formats dates in America/Chicago timezone', () => {
  const utcNoon = Date.UTC(2026, 11, 14, 18, 30, 45);
  const formatted = formatChicagoTime(utcNoon);
  assert.match(formatted, /Dec/);
  assert.match(formatted, /14/);
  assert.match(formatted, /2026/);
  assert.match(formatted, /12:30:45/);
  assert.match(formatted, /PM/);
});

test('notifyConfig returns null when NOTIFY_ENABLED is not true', () => {
  assert.equal(notifyConfig({ NOTIFY_ENABLED: 'false' }), null);
  assert.equal(notifyConfig({ NOTIFY_ENABLED: '' }), null);
  assert.equal(notifyConfig({}), null);
});

test('notifyConfig returns null when EMAIL binding is missing', () => {
  assert.equal(notifyConfig({ NOTIFY_ENABLED: 'true', EMAIL: null, NOTIFY_FROM: 'noreply@example.com' }), null);
  assert.equal(notifyConfig({ NOTIFY_ENABLED: 'true', EMAIL: {}, NOTIFY_FROM: 'noreply@example.com' }), null);
  assert.equal(notifyConfig({ NOTIFY_ENABLED: 'true', NOTIFY_FROM: 'noreply@example.com' }), null);
});

test('notifyConfig returns null when NOTIFY_FROM is missing', () => {
  assert.equal(notifyConfig({ NOTIFY_ENABLED: 'true', EMAIL: { send: () => {} } }), null);
  assert.equal(notifyConfig({ NOTIFY_ENABLED: 'true', EMAIL: { send: () => {} }, NOTIFY_FROM: '' }), null);
});

test('notifyConfig returns config with default recipient when NOTIFY_EMAIL is missing', () => {
  const config = notifyConfig({
    NOTIFY_ENABLED: 'true',
    EMAIL: { send: () => {} },
    NOTIFY_FROM: 'noreply@example.com',
  });
  assert.ok(config);
  assert.equal(config.recipient, DEFAULT_RECIPIENT);
  assert.equal(config.from, 'noreply@example.com');
});

test('notifyConfig uses NOTIFY_EMAIL when provided', () => {
  const config = notifyConfig({
    NOTIFY_ENABLED: 'true',
    EMAIL: { send: () => {} },
    NOTIFY_FROM: 'noreply@example.com',
    NOTIFY_EMAIL: 'custom@example.com',
  });
  assert.ok(config);
  assert.equal(config.recipient, 'custom@example.com');
});

test('sendNotification returns false when config is null', async () => {
  assert.equal(await sendNotification(null, { formName: 'test', fields: {}, pageUrl: '/' }), false);
});

test('sendNotification sends email with correct format', async () => {
  let sentEmail = null;
  const mockBinding = {
    send: async (params) => { sentEmail = params; },
  };
  const config = { binding: mockBinding, recipient: 'admin@example.com', from: 'noreply@example.com' };
  const now = Date.UTC(2026, 11, 14, 18, 30, 45);

  const result = await sendNotification(config, {
    formName: 'ask',
    fields: { name: 'Alice <Test>', email: 'alice@example.com', message: 'Hello & goodbye' },
    pageUrl: '/ask',
    now,
  });

  assert.equal(result, true);
  assert.ok(sentEmail);
  assert.equal(sentEmail.from.email, 'noreply@example.com');
  assert.equal(sentEmail.from.name, 'SheCodesOKC Forms');
  assert.deepEqual(sentEmail.to, [{ email: 'admin@example.com' }]);
  assert.equal(sentEmail.subject, '[SheCodesOKC] New ask submission');
  assert.match(sentEmail.text, /Form: ask/);
  assert.match(sentEmail.text, /name: Alice <Test>/);
  assert.match(sentEmail.text, /message: Hello & goodbye/);
  assert.match(sentEmail.html, /Alice &lt;Test&gt;/);
  assert.match(sentEmail.html, /Hello &amp; goodbye/);
  assert.match(sentEmail.html, /Dec.*14.*2026/);
});

test('sendNotification handles newlines in fields', async () => {
  let sentEmail = null;
  const mockBinding = { send: async (params) => { sentEmail = params; } };
  const config = { binding: mockBinding, recipient: 'admin@example.com', from: 'noreply@example.com' };

  await sendNotification(config, {
    formName: 'volunteer',
    fields: { message: 'Line 1\nLine 2\nLine 3' },
    pageUrl: '/volunteer',
  });

  assert.match(sentEmail.text, /Line 1\nLine 2\nLine 3/);
  assert.match(sentEmail.html, /Line 1<br>Line 2<br>Line 3/);
});

test('sendNotification binding failure propagates', async () => {
  const mockBinding = { send: async () => { throw new Error('Network error'); } };
  const config = { binding: mockBinding, recipient: 'admin@example.com', from: 'noreply@example.com' };

  await assert.rejects(
    sendNotification(config, { formName: 'test', fields: {}, pageUrl: '/' }),
    /Network error/
  );
});

test('queueNotification does nothing when config is null', () => {
  let called = false;
  const ctx = { waitUntil: () => { called = true; } };
  queueNotification({ NOTIFY_ENABLED: 'false' }, ctx, { formName: 'test', fields: {}, pageUrl: '/' });
  assert.equal(called, false);
});

test('queueNotification does nothing when ctx.waitUntil is missing', () => {
  let sent = false;
  const env = {
    NOTIFY_ENABLED: 'true',
    EMAIL: { send: async () => { sent = true; } },
    NOTIFY_FROM: 'noreply@example.com',
  };
  queueNotification(env, {}, { formName: 'test', fields: {}, pageUrl: '/' });
  queueNotification(env, null, { formName: 'test', fields: {}, pageUrl: '/' });
  assert.equal(sent, false);
});

test('queueNotification schedules notification via waitUntil and swallows errors', async () => {
  let scheduledPromise = null;
  const ctx = { waitUntil: (p) => { scheduledPromise = p; } };
  const env = {
    NOTIFY_ENABLED: 'true',
    EMAIL: { send: async () => { throw new Error('Delivery failed'); } },
    NOTIFY_FROM: 'noreply@example.com',
  };

  queueNotification(env, ctx, { formName: 'test', fields: { key: 'value' }, pageUrl: '/test' });

  assert.ok(scheduledPromise);
  await scheduledPromise;
});

test('queueNotification schedules successful notification', async () => {
  let scheduledPromise = null;
  let sentEmail = null;
  const ctx = { waitUntil: (p) => { scheduledPromise = p; } };
  const env = {
    NOTIFY_ENABLED: 'true',
    EMAIL: { send: async (params) => { sentEmail = params; } },
    NOTIFY_FROM: 'noreply@example.com',
    NOTIFY_EMAIL: 'custom@example.com',
  };

  queueNotification(env, ctx, { formName: 'newsletter', fields: { email: 'sub@example.com' }, pageUrl: '/' });

  assert.ok(scheduledPromise);
  await scheduledPromise;
  assert.ok(sentEmail);
  assert.equal(sentEmail.subject, '[SheCodesOKC] New newsletter submission');
});

test('notifyConfig uses the NOTIFY_MAILER service binding when EMAIL is missing', async () => {
  let request = null;
  const service = {
    fetch: async (url, init) => { request = { url, init }; return new Response(JSON.stringify({ ok: true }), { status: 200 }); },
  };
  const config = notifyConfig({ NOTIFY_ENABLED: 'true', NOTIFY_MAILER: service, NOTIFY_FROM: 'notifications@shecodesokc.com' });
  assert.ok(config);
  assert.equal(config.recipient, DEFAULT_RECIPIENT);
  assert.equal(await sendNotification(config, { formName: 'newsletter', fields: { email: 'sub@example.com' }, pageUrl: '/' }), true);
  assert.equal(request.init.method, 'POST');
  const body = JSON.parse(request.init.body);
  assert.equal(body.from.email, 'notifications@shecodesokc.com');
  assert.deepEqual(body.to, [{ email: DEFAULT_RECIPIENT }]);
  assert.equal(body.subject, '[SheCodesOKC] New newsletter submission');
});

test('service mailer failure is swallowed by queueNotification', async () => {
  let scheduled = null;
  const service = { fetch: async () => new Response('no', { status: 502 }) };
  queueNotification(
    { NOTIFY_ENABLED: 'true', NOTIFY_MAILER: service, NOTIFY_FROM: 'notifications@shecodesokc.com' },
    { waitUntil: (p) => { scheduled = p; } },
    { formName: 'ask', fields: {}, pageUrl: '/ask' },
  );
  assert.ok(scheduled);
  await scheduled;
});

test('notifyConfig returns null when neither EMAIL nor NOTIFY_MAILER is bound', () => {
  assert.equal(notifyConfig({ NOTIFY_ENABLED: 'true', NOTIFY_FROM: 'notifications@shecodesokc.com' }), null);
  assert.equal(notifyConfig({ NOTIFY_ENABLED: 'false', NOTIFY_MAILER: { fetch: async () => {} }, NOTIFY_FROM: 'x@example.com' }), null);
});
