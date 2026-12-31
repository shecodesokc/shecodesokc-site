// Framework-free Worker: ordinary HTML POST -> validated, durable D1 row.
// No PII is logged, no public read endpoint, and no notification before storage.
// Accommodates a fully percent-encoded 4,000-character Unicode message plus fields.
// Note: MAX_BODY_BYTES is not exported to avoid Workers runtime errors.
// Tests that need this value should use 64 * 1024 (65536 bytes) directly.
import { queueNotification } from './notify.mjs';
import { confirmLive, registerSignup } from './newsletter.mjs';

const MAX_BODY_BYTES = 64 * 1024;
const TEN_MINUTES = 600_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;
const MIN_FILL_TIME_MS = 3000;
const NEWSLETTER_HOURLY_LIMIT = 3;
const MAX_ATTEMPTS = 5;
const formPaths = { ask: '/ask', job: '/jobs#post', volunteer: '/volunteer#signup', newsletter: '/' };
const schemas = {
  ask: { name: [1, 80], email: [1, 254], topic: [1, 20], message: [1, 4000] },
  job: { company: [1, 120], title: [1, 120], location: [0, 160], url: [1, 1000], description: [1, 600], email: [1, 254] },
  volunteer: { name: [1, 80], email: [1, 254], role: [1, 80], message: [0, 2000] },
  newsletter: { email: [1, 254], consent: [1, 3] },
};
const topics = ['question', 'speak', 'sponsor', 'idea', 'other'];
const roles = ['Greeter', 'A/V helper', 'Speaker wrangler', 'Social and Slack', 'Video and livestream', 'not sure'];
const encoder = new TextEncoder();

function page(status, title, message, path = '/', extraHeaders = {}) {
  // Every interpolated string comes from a fixed message or the local formPaths map.
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | SheCodesOKC</title><style>body{background:#0B0B0F;color:#B9B5C1;font:16px/1.6 system-ui,sans-serif;max-width:44rem;margin:8vh auto;padding:1.5rem}h1{color:#fff;line-height:1.15}a{color:#FF6CAC}a:focus-visible{outline:3px solid #F2B705;outline-offset:3px}p{margin:1.5rem 0}</style><main><h1>${title}</h1><p>${message}</p><p>Use your browser's Back button to review your entries, or <a href="${path}">return to the website</a>.</p></main></html>`, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      ...extraHeaders,
    },
  });
}

function unavailable() {
  return page(503, 'The form is unavailable', 'We could not confirm that your submission was saved. Please try again later or contact the organizers through Techlahoma Slack.', '/', { 'Retry-After': '300' });
}

export function configuration(env) {
  const retention = Number(env.FORM_RETENTION_DAYS);
  if (env.FORMS_ENABLED !== 'true' || !env.FORMS_DB?.prepare ||
      typeof env.FORM_RATE_LIMIT_SECRET !== 'string' || env.FORM_RATE_LIMIT_SECRET.length < 32 ||
      !Number.isInteger(retention) || retention < 1 || retention > 90) return null;
  const origins = String(env.FORM_ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  if (!origins.length || origins.some(origin => {
    try {
      const u = new URL(origin);
      // Allow http for localhost during development
      const isLocalhost = u.hostname === 'localhost' || u.hostname === '127.0.0.1';
      const validProtocol = u.protocol === 'https:' || (isLocalhost && u.protocol === 'http:');
      return !validProtocol || u.origin !== origin;
    } catch { return true; }
  })) return null;
  if (!['manual', 'webhook'].includes(env.FORM_NOTIFICATION_MODE)) return null;
  if (env.FORM_NOTIFICATION_MODE === 'webhook' && !notificationConfig(env)) return null;
  // Any configured secret makes the spam check mandatory. Leave it unset to rely on
  // the honeypot and rate limits, which still work when JavaScript is disabled.
  const turnstileSecret = typeof env.TURNSTILE_SECRET_KEY === 'string' ? env.TURNSTILE_SECRET_KEY : '';
  return { retention, origins, turnstileSecret, turnstileRequired: turnstileSecret.length > 0 };
}

function notificationConfig(env) {
  if (env.FORM_NOTIFICATION_MODE !== 'webhook' || typeof env.FORM_NOTIFICATION_TOKEN !== 'string' || env.FORM_NOTIFICATION_TOKEN.length < 32) return null;
  try {
    const u = new URL(env.FORM_NOTIFICATION_URL);
    if (u.protocol !== 'https:' || u.username || u.password || u.hash) return null;
    return { url: u.href, token: env.FORM_NOTIFICATION_TOKEN };
  } catch { return null; }
}

export function sameOrigin(request, allowed) {
  const origin = new URL(request.url).origin;
  if (!allowed.includes(origin)) return false;
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  if (fetchSite && !['same-origin', 'none'].includes(fetchSite)) return false;
  const supplied = request.headers.get('Origin');
  if (supplied !== null) return supplied === origin;
  // Older browsers may omit Origin but provide Referer on a normal no-JS POST.
  try { return new URL(request.headers.get('Referer')).origin === origin; } catch { return false; }
}

export async function boundedBody(request) {
  const declared = request.headers.get('Content-Length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > MAX_BODY_BYTES)) throw new Error('body-size');
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_BODY_BYTES) { await reader.cancel(); throw new Error('body-size'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const joined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder('utf-8', { fatal: true }).decode(joined);
}

export function validateForm(params, skipTurnstile = false) {
  const form = params.get('form-name');
  if (!Object.hasOwn(schemas, form)) return { error: 'Choose a valid form.' };
  const schema = schemas[form];
  const allowed = new Set(['form-name', 'website', 'cf-turnstile-response', '_t', ...Object.keys(schema)]);
  for (const [key] of params) {
    if (!allowed.has(key) || params.getAll(key).length !== 1) return { error: 'The form contains unsupported or repeated fields.', form };
  }
  if (params.get('website')) return { form, silentDrop: 'honeypot' };
  const turnstileResponse = params.get('cf-turnstile-response') || '';
  if (!skipTurnstile && !turnstileResponse) return { error: 'Please complete the spam check and try again.', form, requiresTurnstile: true };
  const fields = {};
  for (const [key, [min, max]] of Object.entries(schema)) {
    const value = (params.get(key) || '').trim().normalize('NFC');
    // Allow line breaks only in free-text message fields, never mail/URL headers.
    const controls = ['message', 'description'].includes(key) ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/ : /[\u0000-\u001F\u007F]/;
    if (value.length < min || value.length > max || controls.test(value)) return { error: 'Please check the required fields and length limits.', form };
    fields[key] = value;
  }
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(fields.email)) return { error: 'Please enter a valid email address.', form };
  if (form === 'ask' && !topics.includes(fields.topic)) return { error: 'Please choose one of the listed topics.', form };
  if (form === 'volunteer' && !roles.includes(fields.role)) return { error: 'Please choose one of the listed roles.', form };
  if (form === 'newsletter' && fields.consent !== 'yes') return { error: 'Please confirm that you want to request newsletter updates.', form };
  if (form === 'job') {
    try {
      const u = new URL(fields.url);
      if (u.protocol !== 'https:' || u.username || u.password || !u.hostname) throw new Error('url');
      fields.url = u.href;
    } catch { return { error: 'Please use a complete HTTPS application link without a username or password.', form }; }
  }
  return { form, fields, turnstileResponse: params.get('cf-turnstile-response') || '' };
}

export function clientIp(request) {
  const supplied = request.headers.get('CF-Connecting-IP');
  if (supplied && supplied.length <= 64 && /^[0-9a-f:.]+$/i.test(supplied)) return supplied;
  // wrangler pages dev does not always attach the Cloudflare header.
  try {
    const host = new URL(request.url).hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return '127.0.0.1';
  } catch { /* Ignore malformed request URLs. */ }
  return null;
}

export async function verifyTurnstile(token, ip, secretKey, fetcher = fetch) {
  if (!secretKey || !token) return false;
  // Official dummy secrets. They must never be used on the production project.
  if (secretKey === '1x0000000000000000000000000000000AA') return true;
  if (secretKey === '2x0000000000000000000000000000000AA') return false;
  try {
    const body = new URLSearchParams({ secret: secretKey, response: token });
    if (ip) body.set('remoteip', ip);
    const response = await fetcher('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return false;
    const result = await response.json();
    return result.success === true;
  } catch {
    return false;
  }
}

export async function hmac(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return [...new Uint8Array(signature)].map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function generateTimingToken(secret, now = Date.now()) {
  const timestamp = now.toString(36);
  const sig = (await hmac(secret, `timing:${timestamp}`)).slice(0, 16);
  return `${timestamp}.${sig}`;
}

export async function verifyTimingToken(secret, token, now = Date.now()) {
  if (typeof token !== 'string' || !token.includes('.')) return { valid: false };
  const [timestampStr, sig] = token.split('.');
  if (!timestampStr || !sig || sig.length !== 16) return { valid: false };
  const timestamp = parseInt(timestampStr, 36);
  if (!Number.isFinite(timestamp) || timestamp < 0) return { valid: false };
  const expected = (await hmac(secret, `timing:${timestampStr}`)).slice(0, 16);
  if (sig !== expected) return { valid: false };
  const elapsed = now - timestamp;
  if (elapsed < 0 || elapsed > 24 * 60 * 60 * 1000) return { valid: false };
  return { valid: true, elapsed };
}

function accepted(form, duplicate = false, newsletterLive = false) {
  return page(duplicate ? 200 : 201, form === 'newsletter' && newsletterLive ? 'Check your inbox to confirm' : 'Your submission is saved', form === 'newsletter'
    ? (newsletterLive
      ? 'We sent you an email with a confirmation link. Open it and press Confirm my subscription to join the monthly newsletter. If you do not see it, check your spam folder.'
      : 'Your newsletter request is saved for organizer review. This does not yet confirm an active mailing-list subscription.')
    : 'Your submission is saved for organizer review. This confirms storage, not email delivery or a promised reply time.', formPaths[form]);
}

function silentlyAccepted(form) {
  const newsletterMsg = 'Your newsletter request is saved for organizer review. This does not yet confirm an active mailing-list subscription.';
  const otherMsg = 'Your submission is saved for organizer review. This confirms storage, not email delivery or a promised reply time.';
  return page(201, 'Your submission is saved', form === 'newsletter' ? newsletterMsg : otherMsg, formPaths[form] || '/');
}

export async function handleTimingToken(request, env, now = Date.now()) {
  if (request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
  }
  const secret = env.FORM_RATE_LIMIT_SECRET;
  if (typeof secret !== 'string' || secret.length < 32) {
    return new Response(JSON.stringify({ error: 'unavailable' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    });
  }
  const token = await generateTimingToken(secret, now);
  return new Response(JSON.stringify({ token }), {
    status: 200,
    headers: {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

export async function handleForm(request, env, ctx = {}, now = Date.now(), fetcher = fetch) {
  if (request.method !== 'POST') return page(405, 'Use the website form', 'This address accepts form submissions only.', '/', { Allow: 'POST' });
  const config = configuration(env);
  if (!config) return unavailable();
  if (!sameOrigin(request, config.origins)) return page(403, 'Please use the website form', 'Open the form on this website and submit it from there.');
  if (!/^application\/x-www-form-urlencoded(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type') || '')) {
    return page(415, 'Unsupported form format', 'Use the ordinary website form. File uploads and JSON submissions are not accepted.');
  }
  let params;
  try { params = new URLSearchParams(await boundedBody(request)); }
  catch (err) { return page(err.message === 'body-size' ? 413 : 400, 'The form could not be read', 'Please shorten your submission and use the website form.'); }

  const data = validateForm(params, !config.turnstileRequired);
  if (data.silentDrop) return silentlyAccepted(data.form);
  if (data.error) return page(400, 'Please check your submission', data.error, formPaths[data.form] || '/');

  const timingToken = params.get('_t') || '';
  if (timingToken) {
    const timing = await verifyTimingToken(env.FORM_RATE_LIMIT_SECRET, timingToken, now);
    if (timing.valid && timing.elapsed < MIN_FILL_TIME_MS) {
      return silentlyAccepted(data.form);
    }
  }

  // Cloudflare supplies this header in production. Do not trust client forwarding headers.
  const ip = clientIp(request);
  if (!ip) return unavailable();
  if (config.turnstileRequired) {
    const turnstileValid = await verifyTurnstile(data.turnstileResponse, ip, config.turnstileSecret, fetcher);
    if (!turnstileValid) return page(400, 'Spam check failed', 'Please complete the spam check and try again. If this keeps happening, contact us through Techlahoma Slack.', formPaths[data.form] || '/');
  }
  const dayStart = Math.floor(now / DAY) * DAY;
  const clientHash = await hmac(env.FORM_RATE_LIMIT_SECRET, `client:${dayStart}:${ip}`);
  const priorDayClientHash = await hmac(env.FORM_RATE_LIMIT_SECRET, `client:${dayStart - DAY}:${ip}`);
  const dedupeHash = await hmac(env.FORM_RATE_LIMIT_SECRET, `submission:${ip}:${data.form}:${JSON.stringify(data.fields)}`);
  const db = env.FORMS_DB;
  try {
    await db.prepare('DELETE FROM form_submissions WHERE expires_at <= ?').bind(now).run();

    if (data.form === 'newsletter') {
      const hourAgo = now - HOUR;
      const hourlyCount = await db.prepare(
        "SELECT count(*) AS n FROM form_submissions WHERE form_name = 'newsletter' AND client_hash IN (?, ?) AND created_at >= ?"
      ).bind(clientHash, priorDayClientHash, hourAgo).first();
      if (hourlyCount && hourlyCount.n >= NEWSLETTER_HOURLY_LIMIT) {
        return silentlyAccepted(data.form);
      }
    }

    const prior = await db.prepare('SELECT id FROM form_submissions WHERE dedupe_hash = ? AND created_at >= ? AND expires_at > ?').bind(dedupeHash, now - TEN_MINUTES, now).first();
    if (prior) {
      let live = false;
      if (data.form === 'newsletter' && confirmLive(env)) {
        const signup = await registerSignup(env, data.fields.email, now);
        live = ['confirm_sent', 'pending_recent', 'already_confirmed'].includes(signup.state);
      }
      return accepted(data.form, true, live);
    }
    const id = crypto.randomUUID();
    // Quota check + write are one SQLite statement, so concurrent requests cannot
    // all pass a separate check before inserting. Limits count saved submissions.
    const result = await db.prepare(`INSERT INTO form_submissions
      (id, form_name, fields_json, created_at, expires_at, client_hash, dedupe_hash, notification_state)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT count(*) FROM form_submissions WHERE client_hash IN (?, ?) AND created_at >= ?) < 5
        AND (SELECT count(*) FROM form_submissions WHERE client_hash = ? AND created_at >= ?) < 20
        AND (SELECT count(*) FROM form_submissions WHERE created_at >= ?) < 1000
        AND NOT EXISTS (SELECT 1 FROM form_submissions WHERE dedupe_hash = ? AND created_at >= ? AND expires_at > ?)`).bind(id, data.form, JSON.stringify(data.fields), now, now + config.retention * DAY,
      clientHash, dedupeHash, env.FORM_NOTIFICATION_MODE === 'webhook' ? 'pending' : 'manual',
      clientHash, priorDayClientHash, now - TEN_MINUTES, clientHash, dayStart, dayStart, dedupeHash, now - TEN_MINUTES, now).run();
    if (!result.success) return unavailable();
    if (result.meta.changes !== 1) {
      const duplicate = await db.prepare('SELECT id FROM form_submissions WHERE dedupe_hash = ? AND created_at >= ? AND expires_at > ?').bind(dedupeHash, now - TEN_MINUTES, now).first();
      if (duplicate) return accepted(data.form, true);
      return page(429, 'Please try again later', 'The submission limit has been reached. Your submission was not saved. Please wait or contact the organizers through Techlahoma Slack.', formPaths[data.form], { 'Retry-After': '600' });
    }
    // Storage is already durable. Notification failure must not turn a saved
    // submission into an apparent rejection and encourage duplicate resubmission.
    if (env.FORM_NOTIFICATION_MODE === 'webhook' && typeof ctx.waitUntil === 'function') {
      try { ctx.waitUntil(deliverNotification(env, id, now).catch(() => {})); }
      catch { /* The durable outbox is retried by maintenance, without resubmission. */ }
    }
    queueNotification(env, ctx, { formName: data.form, fields: data.fields, pageUrl: formPaths[data.form] || '/', now });
    let newsletterLive = false;
    if (data.form === 'newsletter' && confirmLive(env)) {
      const signup = await registerSignup(env, data.fields.email, now);
      // Only say a confirmation email was sent when it actually was.
      newsletterLive = ['confirm_sent', 'pending_recent', 'already_confirmed'].includes(signup.state);
    }
    return accepted(data.form, false, newsletterLive);
  } catch { return unavailable(); }
}

export async function deliverNotification(env, id, now = Date.now(), fetcher = fetch) {
  const config = notificationConfig(env);
  if (!config || !env.FORMS_DB?.prepare) return false;
  const db = env.FORMS_DB;
  const row = await db.prepare(`UPDATE form_submissions SET notification_state = 'sending',
      notification_attempts = notification_attempts + 1, lease_until = ?
    WHERE id = ? AND expires_at > ? AND notification_attempts < ?
      AND ((notification_state = 'pending' AND next_attempt_at <= ?)
        OR (notification_state = 'sending' AND lease_until <= ?))
    RETURNING id, form_name, created_at, notification_attempts`).bind(now + 60_000, id, now, MAX_ATTEMPTS, now, now).first();
  if (!row) return false;
  let delivered = false;
  try {
    const response = await fetcher(config.url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(5000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.token}`, 'Idempotency-Key': `form-submission-${row.id}` },
      // Metadata only. Do not forward contact details or message bodies to an
      // arbitrary notification provider. Organizers read private D1 separately.
      body: JSON.stringify({ event: 'form_submission.saved', submissionId: row.id, form: row.form_name, createdAt: new Date(row.created_at).toISOString() }),
    });
    delivered = response.ok;
    await response.body?.cancel();
  } catch { /* Leave a retryable record; never log tokens, bodies, or addresses. */ }
  await db.prepare(`UPDATE form_submissions SET notification_state = ?, next_attempt_at = ?, lease_until = 0
    WHERE id = ? AND notification_state = 'sending' AND notification_attempts = ?`).bind(
    delivered ? 'sent' : row.notification_attempts >= MAX_ATTEMPTS ? 'failed' : 'pending',
    delivered ? 0 : now + Math.min(3600_000, 60_000 * 2 ** (row.notification_attempts - 1)), row.id, row.notification_attempts).run();
  return delivered;
}

export async function maintainForms(env, now = Date.now(), fetcher = fetch) {
  if (!env.FORMS_DB?.prepare) return;
  // Purge only form_submissions. project_submissions stay until an organizer reviews them.
  await env.FORMS_DB.prepare('DELETE FROM form_submissions WHERE expires_at <= ?').bind(now).run();
  await env.FORMS_DB.prepare("UPDATE form_submissions SET notification_state = 'failed', lease_until = 0 WHERE notification_state = 'sending' AND lease_until <= ? AND notification_attempts >= ?").bind(now, MAX_ATTEMPTS).run();
  if (!notificationConfig(env)) return;
  const { results } = await env.FORMS_DB.prepare(`SELECT id FROM form_submissions
    WHERE expires_at > ? AND notification_attempts < ? AND
      ((notification_state = 'pending' AND next_attempt_at <= ?) OR (notification_state = 'sending' AND lease_until <= ?))
    ORDER BY created_at LIMIT 10`).bind(now, MAX_ATTEMPTS, now, now).all();
  for (const { id } of results) await deliverNotification(env, id, now, fetcher);
}

