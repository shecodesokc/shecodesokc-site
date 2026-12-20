// SheCodesOKC newsletter mailer.
// Called only by the shecodesokc-review Pages Functions through a service binding.
// No public route (workers.dev and preview URLs disabled). Holds the send_email
// binding, which Pages itself cannot use.
// Sends only from the newsletter address. Confirmation and test emails go only
// to the site owner's test addresses unless 
// this Worker enforces the sender and refuses unknown message kinds.
// Never logs message contents or addresses.

const FROM = 'hello@shecodesokc.com';
const OWNER = 'shandaokcwebdev@gmail.com';
const TEST_PREFIX = 'shandaokcwebdev+';

function addressOf(value) {
  if (typeof value === 'string') return value.trim().toLowerCase();
  if (value && typeof value.email === 'string') return value.email.trim().toLowerCase();
  return '';
}

function isOwnerTest(email) {
  return email === OWNER || (email.startsWith(TEST_PREFIX) && email.endsWith('@gmail.com'));
}

const ALLOWED_HEADERS = new Set(['List-Unsubscribe', 'List-Unsubscribe-Post', 'List-Id']);

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    let msg;
    try { msg = await request.json(); } catch { return new Response('Bad request', { status: 400 }); }
    const kind = msg?.kind;
    if (!['confirm', 'test', 'issue'].includes(kind)) return new Response('Bad request', { status: 400 });
    const to = addressOf(msg.to);
    if (!to || Array.isArray(msg.to) || msg.cc || msg.bcc) return new Response('Recipient not allowed', { status: 403 });
    if (addressOf(msg.from) !== FROM) return new Response('Sender not allowed', { status: 403 });
    // Hard safety gate: until the Pages side is approved to email real people,
    // confirmation and test messages may only go to the owner's own addresses,
    // and issues to subscribers are refused entirely.
    if (kind === 'issue' && env.ALLOW_SUBSCRIBER_ISSUES !== 'true') return Response.json({ ok: false, code: 'issues_disabled' }, { status: 403 });
    // Confirmations may go to any signup once ALLOW_PUBLIC_SIGNUP_EMAIL is true.
    // Test issues stay limited to the owner's own addresses either way.
    const publicConfirm = kind === 'confirm' && env.ALLOW_PUBLIC_SIGNUP_EMAIL === 'true';
    if (kind !== 'issue' && !publicConfirm && !isOwnerTest(to)) {
      return Response.json({ ok: false, code: 'recipient_not_allowed_yet' }, { status: 403 });
    }
    if (typeof msg.subject !== 'string' || !msg.subject) return new Response('Bad request', { status: 400 });
    const headers = {};
    for (const [k, v] of Object.entries(msg.headers || {})) {
      if (ALLOWED_HEADERS.has(k) && typeof v === 'string') headers[k] = v;
    }
    try {
      const result = await env.EMAIL.send({
        from: { email: FROM, name: 'SheCodesOKC' },
        replyTo: { email: FROM, name: 'SheCodesOKC' },
        to: [{ email: to }],
        subject: msg.subject.slice(0, 200),
        text: typeof msg.text === 'string' ? msg.text : undefined,
        html: typeof msg.html === 'string' ? msg.html : undefined,
        ...(Object.keys(headers).length ? { headers } : {}),
      });
      return Response.json({ ok: true, messageId: result?.messageId ?? null });
    } catch (error) {
      return Response.json({ ok: false, code: error?.code ?? 'send_failed' }, { status: 502 });
    }
  },
};
