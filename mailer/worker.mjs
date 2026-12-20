// SheCodesOKC form notification mailer.
// Called only by the shecodesokc-review Pages Functions through a service binding.
// No public route (workers.dev and preview URLs disabled). Holds the send_email
// binding, which Pages itself cannot use.
// Sends only to the site owner, only from the site's notifications address.
// Never logs message contents.

const OWNER = 'shandaokcwebdev@gmail.com';
const FROM = 'notifications@shecodesokc.com';

function addressOf(value) {
  if (typeof value === 'string') return value.trim().toLowerCase();
  if (value && typeof value.email === 'string') return value.email.trim().toLowerCase();
  return '';
}

export default {
  async fetch(request, env) {
    if (request.method !== 'POST') return new Response('Method not allowed', { status: 405 });
    let msg;
    try { msg = await request.json(); } catch { return new Response('Bad request', { status: 400 }); }
    const to = Array.isArray(msg?.to) ? msg.to : [msg?.to];
    if (to.length !== 1 || addressOf(to[0]) !== OWNER) return new Response('Recipient not allowed', { status: 403 });
    if (msg.cc || msg.bcc) return new Response('Recipient not allowed', { status: 403 });
    if (addressOf(msg.from) !== FROM) return new Response('Sender not allowed', { status: 403 });
    if (typeof msg.subject !== 'string' || !msg.subject) return new Response('Bad request', { status: 400 });
    try {
      const result = await env.EMAIL.send({
        from: { email: FROM, name: typeof msg.from?.name === 'string' ? msg.from.name : 'SheCodesOKC Forms' },
        // Plain strings: the binding requires a name when an address is an object.
        to: [OWNER],
        subject: msg.subject.slice(0, 200),
        text: typeof msg.text === 'string' ? msg.text : undefined,
        html: typeof msg.html === 'string' ? msg.html : undefined,
      });
      return Response.json({ ok: true, messageId: result?.messageId ?? null });
    } catch (error) {
      return Response.json({ ok: false, code: error?.code ?? 'send_failed' }, { status: 502 });
    }
  },
};
