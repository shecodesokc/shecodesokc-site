// SheCodesOKC newsletter mailing list: double opt-in signup, confirm and
// unsubscribe pages, and an organizer-only page for sending an issue.
// Sending goes through the NEWSLETTER_MAILER service binding (a small Worker
// that holds the send_email binding, which Pages cannot use).
// No open or click tracking. No addresses are logged.

const DAY = 86_400_000;
const CONFIRM_TTL = 7 * DAY;
const RESEND_GAP = 10 * 60_000;
const SITE = 'https://shecodesokc.com';
const FROM_DEFAULT = 'hello@shecodesokc.com';
const TEST_PREFIX = 'shandaokcwebdev+';
const TEST_OWNER = 'shandaokcwebdev@gmail.com';
const encoder = new TextEncoder();

export function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function b64url(bytes) {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

export function randomToken() {
  return b64url(crypto.getRandomValues(new Uint8Array(32)));
}

export async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hmacToken(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return b64url(new Uint8Array(sig));
}

export function normalizeEmail(value) {
  return String(value || '').trim().normalize('NFC').toLowerCase();
}

export function isTestAddress(email) {
  const e = normalizeEmail(email);
  return e === TEST_OWNER || (e.startsWith(TEST_PREFIX) && e.endsWith('@gmail.com'));
}

export function newsletterConfig(env) {
  const secret = typeof env.FORM_RATE_LIMIT_SECRET === 'string' && env.FORM_RATE_LIMIT_SECRET.length >= 32 ? env.FORM_RATE_LIMIT_SECRET : null;
  return {
    secret,
    mailer: env.NEWSLETTER_MAILER && typeof env.NEWSLETTER_MAILER.fetch === 'function' ? env.NEWSLETTER_MAILER : null,
    from: env.NEWSLETTER_FROM || FROM_DEFAULT,
    confirmEnabled: env.NEWSLETTER_CONFIRM_ENABLED === 'true',
    sendEnabled: env.NEWSLETTER_SEND_ENABLED === 'true',
    testAllowlist: String(env.NEWSLETTER_TEST_ALLOWLIST || '').split(',').map(normalizeEmail).filter(Boolean),
    postalAddress: String(env.NEWSLETTER_POSTAL_ADDRESS || '').trim(),
  };
}

export function confirmLive(env) {
  const c = newsletterConfig(env);
  return Boolean(c.confirmEnabled && c.mailer && c.secret && env.FORMS_DB?.prepare);
}

async function unsubscribeToken(secret, id) {
  return hmacToken(secret, 'newsletter-unsubscribe:' + id);
}

function page(status, title, bodyHtml, extraHeaders = {}) {
  return new Response('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>' + escapeHtml(title) + ' | SheCodesOKC</title><style>body{background:#0B0B0F;color:#B9B5C1;font:16px/1.6 system-ui,sans-serif;max-width:44rem;margin:8vh auto;padding:1.5rem}h1,h2{color:#fff;line-height:1.15}a{color:#FF6CAC}a:focus-visible,button:focus-visible,input:focus-visible,textarea:focus-visible{outline:3px solid #F2B705;outline-offset:3px}p{margin:1.2rem 0}button{min-height:48px;padding:10px 20px;border-radius:999px;border:2px solid #FF6CAC;background:#FF6CAC;color:#0B0B0F;cursor:pointer;font:600 16px/1.2 system-ui,sans-serif}button.secondary{background:transparent;color:#fff;border-color:#77717E}input[type=text],textarea{width:100%;box-sizing:border-box;background:#16161D;color:#fff;border:1px solid #3A3A48;border-radius:8px;padding:10px;font:16px/1.5 system-ui,sans-serif}textarea{min-height:16rem}label{display:block;margin-top:1rem;color:#fff;font-weight:600}.note{border-left:4px solid #F2B705;padding:.4rem 1rem;background:#16161D}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #2E2E3A;padding:.4rem;text-align:left;vertical-align:top}code{color:#fff}</style><main><h1>' + escapeHtml(title) + '</h1>' + bodyHtml + '</main></html>', {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Robots-Tag': 'noindex, nofollow',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      ...extraHeaders,
    },
  });
}

async function sendMail(config, message) {
  if (!config.mailer) return { ok: false, code: 'no_mailer' };
  try {
    const response = await config.mailer.fetch('https://newsletter-mailer/send', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...message, from: { email: config.from, name: 'SheCodesOKC' }, replyTo: config.from }),
    });
    let body = {};
    try { body = await response.json(); } catch { /* ignore */ }
    return { ok: response.ok && body.ok === true, code: body.code || (response.ok ? null : 'http_' + response.status) };
  } catch {
    return { ok: false, code: 'mailer_unreachable' };
  }
}

function footerText(config, unsubUrl) {
  const lines = [
    '',
    '--',
    'You are getting this because you confirmed your subscription to the SheCodesOKC monthly newsletter.',
    'Unsubscribe: ' + unsubUrl,
    'SheCodesOKC' + (config.postalAddress ? ', ' + config.postalAddress : ''),
  ];
  return lines.join('\n');
}

function textToHtml(text) {
  return escapeHtml(text).split(/\n{2,}/).map((para) => '<p>' + para.replace(/\n/g, '<br>') + '</p>').join('\n');
}

function footerHtml(config, unsubUrl) {
  return '<hr style="border:0;border-top:1px solid #ddd;margin:24px 0"><p style="font-size:13px;color:#555">You are getting this because you confirmed your subscription to the SheCodesOKC monthly newsletter.<br><a href="' + escapeHtml(unsubUrl) + '">Unsubscribe</a><br>SheCodesOKC' + (config.postalAddress ? ', ' + escapeHtml(config.postalAddress) : '') + '</p>';
}

export function buildConfirmEmail(confirmUrl) {
  const text = 'Hi,\n\nPlease confirm that you want the SheCodesOKC monthly newsletter: the next meetup, the last recording, and who\'s hiring.\n\nConfirm your subscription:\n' + confirmUrl + '\n\nIf you did not sign up, you can ignore this email. You will not be added unless you confirm. The link expires in 7 days.\n\nSheCodesOKC\n' + SITE + '\n';
  const html = '<!doctype html><html lang="en"><body style="font-family:system-ui,sans-serif;max-width:600px;margin:20px auto;color:#222"><p>Hi,</p><p>Please confirm that you want the SheCodesOKC monthly newsletter: the next meetup, the last recording, and who\'s hiring.</p><p><a href="' + escapeHtml(confirmUrl) + '" style="display:inline-block;background:#FF6CAC;color:#0B0B0F;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">Confirm your subscription</a></p><p>Or copy this link: <a href="' + escapeHtml(confirmUrl) + '">' + escapeHtml(confirmUrl) + '</a></p><p>If you did not sign up, you can ignore this email. You will not be added unless you confirm. The link expires in 7 days.</p><p>SheCodesOKC<br><a href="' + SITE + '">' + SITE + '</a></p></body></html>';
  return { subject: 'Please confirm your SheCodesOKC newsletter subscription', text, html };
}

export function buildIssueEmail(config, { subject, body, unsubUrl, test }) {
  const text = body.trim() + '\n' + footerText(config, unsubUrl) + '\n';
  const html = '<!doctype html><html lang="en"><body style="font-family:system-ui,sans-serif;max-width:600px;margin:20px auto;color:#222;line-height:1.6">' + (test ? '<p style="background:#fff4cc;padding:8px"><strong>Test issue.</strong> Only test addresses received this.</p>' : '') + textToHtml(body.trim()) + footerHtml(config, unsubUrl) + '</body></html>';
  return { subject: test ? '[Test] ' + subject : subject, text, html };
}

// Called after a newsletter form submission has been saved to form_submissions.
// Never throws: the form response must not depend on the mailing list.
export async function registerSignup(env, email, now = Date.now()) {
  const config = newsletterConfig(env);
  if (!confirmLive(env)) return { state: 'disabled' };
  const db = env.FORMS_DB;
  const normalized = normalizeEmail(email);
  try {
    let row = await db.prepare('SELECT * FROM newsletter_subscribers WHERE email = ?').bind(normalized).first();
    if (row && row.status === 'confirmed') return { state: 'already_confirmed' };
    const id = row ? row.id : crypto.randomUUID();
    if (row && row.status === 'pending' && row.confirm_sent_at && now - row.confirm_sent_at < RESEND_GAP) return { state: 'pending_recent' };
    const token = randomToken();
    const tokenHash = await sha256(token);
    const unsubHash = await sha256(await unsubscribeToken(config.secret, id));
    if (!row) {
      await db.prepare('INSERT INTO newsletter_subscribers (id, email, status, confirm_token_hash, confirm_expires_at, unsubscribe_token_hash, is_test, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, normalized, 'pending', tokenHash, now + CONFIRM_TTL, unsubHash, isTestAddress(normalized) ? 1 : 0, now, now).run();
    } else {
      await db.prepare("UPDATE newsletter_subscribers SET status = 'pending', confirm_token_hash = ?, confirm_expires_at = ?, unsubscribed_at = NULL, updated_at = ? WHERE id = ?")
        .bind(tokenHash, now + CONFIRM_TTL, now, id).run();
    }
    const confirmUrl = SITE + '/newsletter/confirm?token=' + encodeURIComponent(token);
    const result = await sendMail(config, { kind: 'confirm', to: normalized, ...buildConfirmEmail(confirmUrl) });
    if (result.ok) {
      await db.prepare('UPDATE newsletter_subscribers SET confirm_sent_at = ?, updated_at = ? WHERE id = ?').bind(now, now, id).run();
      return { state: 'confirm_sent' };
    }
    return { state: 'confirm_failed', code: result.code };
  } catch {
    return { state: 'error' };
  }
}

function validToken(token) {
  return typeof token === 'string' && /^[A-Za-z0-9_-]{40,50}$/.test(token);
}

async function readForm(request) {
  const type = request.headers.get('Content-Type') || '';
  if (!/^application\/x-www-form-urlencoded/i.test(type)) return null;
  const text = await request.text();
  if (text.length > 64 * 1024) return null;
  return new URLSearchParams(text);
}

export async function handleConfirm(request, env, now = Date.now()) {
  const db = env.FORMS_DB;
  if (!db?.prepare) return page(503, 'Newsletter is unavailable', '<p>Please try again later.</p>');
  const url = new URL(request.url);
  if (request.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    if (!validToken(token)) return page(400, 'This confirmation link is not valid', '<p>Check that you copied the whole link from the email.</p>');
    const row = await db.prepare('SELECT status, confirm_expires_at FROM newsletter_subscribers WHERE confirm_token_hash = ?').bind(await sha256(token)).first();
    if (!row) return page(400, 'This confirmation link is not valid', '<p>It may have been replaced by a newer email, or already used. You can <a href="/#newsletter">sign up again</a> from the footer.</p>');
    if (row.status === 'confirmed') return page(200, 'You are subscribed', '<p>This email is already confirmed for the SheCodesOKC monthly newsletter.</p><p><a href="/">Back to the site</a></p>');
    if (!row.confirm_expires_at || row.confirm_expires_at < now) return page(400, 'This confirmation link has expired', '<p>Please <a href="/#newsletter">sign up again</a> to get a new link.</p>');
    // Opening the link does not confirm: mail scanners sometimes open links.
    return page(200, 'Confirm your subscription', '<p>Press the button to confirm that you want the SheCodesOKC monthly newsletter: once a month, the next meetup, the last recording, and who\'s hiring.</p><form method="POST" action="/newsletter/confirm"><input type="hidden" name="token" value="' + escapeHtml(token) + '"><button type="submit">Confirm my subscription</button></form>');
  }
  if (request.method !== 'POST') return page(405, 'Use the link in the email', '<p>This page confirms newsletter subscriptions.</p>', { Allow: 'GET, POST' });
  const form = await readForm(request);
  const token = form?.get('token') || '';
  if (!validToken(token)) return page(400, 'This confirmation link is not valid', '<p>Please use the link from the email.</p>');
  const hash = await sha256(token);
  const result = await db.prepare("UPDATE newsletter_subscribers SET status = 'confirmed', confirmed_at = ?, confirm_token_hash = NULL, confirm_expires_at = NULL, updated_at = ? WHERE confirm_token_hash = ? AND status = 'pending' AND confirm_expires_at >= ?")
    .bind(now, now, hash, now).run();
  if (result.meta?.changes === 1) return page(200, 'You are subscribed', '<p>Thanks for confirming. You will get the SheCodesOKC newsletter once a month: the next meetup, the last recording, and who\'s hiring. Every issue has an unsubscribe link.</p><p><a href="/">Back to the site</a></p>');
  return page(400, 'This confirmation link is not valid', '<p>It may have expired or already been used. If you already confirmed, you are subscribed. Otherwise, <a href="/#newsletter">sign up again</a>.</p>');
}

async function findByUnsubToken(db, token) {
  if (!validToken(token)) return null;
  return db.prepare('SELECT id, status FROM newsletter_subscribers WHERE unsubscribe_token_hash = ?').bind(await sha256(token)).first();
}

export async function handleUnsubscribe(request, env, now = Date.now()) {
  const db = env.FORMS_DB;
  if (!db?.prepare) return page(503, 'Newsletter is unavailable', '<p>Please try again later.</p>');
  const url = new URL(request.url);
  if (request.method === 'GET') {
    const token = url.searchParams.get('token') || '';
    const row = await findByUnsubToken(db, token);
    if (!row) return page(400, 'This unsubscribe link is not valid', '<p>Reply to any newsletter email and ask to be removed, or write to <a href="mailto:hello@shecodesokc.com">hello@shecodesokc.com</a>.</p>');
    if (row.status === 'unsubscribed') return page(200, 'You are unsubscribed', '<p>This email will not get the SheCodesOKC newsletter.</p><p><a href="/">Back to the site</a></p>');
    return page(200, 'Unsubscribe from the newsletter', '<p>Press the button to stop getting the SheCodesOKC monthly newsletter.</p><form method="POST" action="/newsletter/unsubscribe"><input type="hidden" name="token" value="' + escapeHtml(token) + '"><button type="submit">Unsubscribe</button></form>');
  }
  if (request.method !== 'POST') return page(405, 'Use the unsubscribe link', '<p>This page unsubscribes newsletter readers.</p>', { Allow: 'GET, POST' });
  // RFC 8058 one-click: mail clients POST "List-Unsubscribe=One-Click" to the URL in the header.
  let token = url.searchParams.get('token') || '';
  const form = await readForm(request);
  if (!token && form) token = form.get('token') || '';
  const row = await findByUnsubToken(db, token);
  if (!row) return page(400, 'This unsubscribe link is not valid', '<p>Write to <a href="mailto:hello@shecodesokc.com">hello@shecodesokc.com</a> to be removed.</p>');
  if (row.status !== 'unsubscribed') {
    await db.prepare("UPDATE newsletter_subscribers SET status = 'unsubscribed', unsubscribed_at = ?, confirm_token_hash = NULL, updated_at = ? WHERE id = ?").bind(now, now, row.id).run();
  }
  return page(200, 'You are unsubscribed', '<p>This email will not get the SheCodesOKC newsletter anymore.</p><p><a href="/">Back to the site</a></p>');
}

// ---- Organizer page -------------------------------------------------------

function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf('=');
    if (eq !== -1 && trimmed.slice(0, eq) === name) return trimmed.slice(eq + 1);
  }
  return '';
}

async function currentUser(db, request, now) {
  const token = readCookie(request, 'sc_session');
  if (!/^[A-Za-z0-9_-]{40,80}$/.test(token)) return null;
  return db.prepare('SELECT users.id AS id, users.email AS email, users.is_admin AS is_admin FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.token_hash = ? AND sessions.expires_at > ?')
    .bind(await sha256(token), now).first();
}

function isOrganizer(user, env) {
  const admins = String(env.ADMIN_EMAILS || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  return Boolean(user && Number(user.is_admin) === 1 && admins.includes(String(user.email).toLowerCase()));
}

function sameOrigin(request) {
  let origin;
  try { origin = new URL(request.url).origin; } catch { return false; }
  const fetchSite = request.headers.get('Sec-Fetch-Site');
  if (fetchSite && !['same-origin', 'none'].includes(fetchSite)) return false;
  const supplied = request.headers.get('Origin');
  if (supplied !== null) return supplied === origin;
  try { return new URL(request.headers.get('Referer')).origin === origin; } catch { return false; }
}

async function counts(db) {
  const { results } = await db.prepare('SELECT status, is_test, count(*) AS n FROM newsletter_subscribers GROUP BY status, is_test').all();
  const c = { confirmed: 0, confirmedTest: 0, pending: 0, unsubscribed: 0 };
  for (const r of results || []) {
    if (r.status === 'confirmed') { if (r.is_test) c.confirmedTest += r.n; else c.confirmed += r.n; }
    else if (r.status === 'pending') c.pending += r.n;
    else if (r.status === 'unsubscribed') c.unsubscribed += r.n;
  }
  return c;
}

async function legacyRequests(db) {
  // Earlier footer signups saved only as form requests. Read-only.
  const { results } = await db.prepare("SELECT fields_json, created_at FROM form_submissions WHERE form_name = 'newsletter' ORDER BY created_at").all();
  const out = [];
  for (const r of results || []) {
    let email = '';
    try { email = normalizeEmail(JSON.parse(r.fields_json).email); } catch { /* skip */ }
    if (email) out.push({ email, created_at: r.created_at });
  }
  return out;
}

async function adminHtml(env, db, notice = '') {
  const config = newsletterConfig(env);
  const c = await counts(db);
  const legacy = await legacyRequests(db);
  const legacyRows = [];
  for (const l of legacy) {
    const s = await db.prepare('SELECT status FROM newsletter_subscribers WHERE email = ?').bind(l.email).first();
    legacyRows.push('<tr><td>' + escapeHtml(l.email) + '</td><td>' + escapeHtml(new Date(l.created_at).toLocaleString('en-US', { timeZone: 'America/Chicago' })) + ' CT</td><td>' + escapeHtml(s ? s.status : 'not on the list') + '</td></tr>');
  }
  const { results: issues } = await db.prepare('SELECT subject, mode, created_at, sent_count, failed_count FROM newsletter_issues ORDER BY created_at DESC LIMIT 10').all();
  const issueRows = (issues || []).map((i) => '<tr><td>' + escapeHtml(i.subject) + '</td><td>' + escapeHtml(i.mode) + '</td><td>' + escapeHtml(new Date(i.created_at).toLocaleString('en-US', { timeZone: 'America/Chicago' })) + ' CT</td><td>' + i.sent_count + '</td><td>' + i.failed_count + '</td></tr>').join('');
  const blockers = [];
  if (!config.sendEnabled) blockers.push('Sending issues to subscribers is switched off (NEWSLETTER_SEND_ENABLED).');
  if (!config.postalAddress) blockers.push('No postal address is set (NEWSLETTER_POSTAL_ADDRESS). US anti-spam law requires one in every issue.');
  if (!config.mailer) blockers.push('The newsletter mailer is not connected.');
  const liveAllowed = blockers.length === 0;
  const body = (notice ? '<p class="note">' + notice + '</p>' : '') +
    '<p>Private organizer page. <a href="/admin">Form submissions</a></p>' +
    '<h2>Subscribers</h2><table><tr><th>Confirmed</th><th>Confirmed test addresses</th><th>Pending confirmation</th><th>Unsubscribed</th></tr><tr><td>' + c.confirmed + '</td><td>' + c.confirmedTest + '</td><td>' + c.pending + '</td><td>' + c.unsubscribed + '</td></tr></table>' +
    '<p>Signup confirmation emails: <strong>' + (config.confirmEnabled ? 'on' : 'off') + '</strong>. Issue sending: <strong>' + (config.sendEnabled ? 'on' : 'off') + '</strong>. Postal address: <strong>' + (config.postalAddress ? escapeHtml(config.postalAddress) : 'not set') + '</strong>.</p>' +
    '<h2>Earlier newsletter requests</h2><p>These people asked for updates before the mailing list existed. They are not emailed unless they confirm.</p><table><tr><th>Email</th><th>Requested</th><th>List status</th></tr>' + (legacyRows.join('') || '<tr><td colspan="3">None</td></tr>') + '</table>' +
    '<h2>Write an issue</h2>' +
    '<form method="POST" action="/admin/newsletter"><label for="subject">Subject</label><input type="text" id="subject" name="subject" maxlength="150" required>' +
    '<label for="body">Message (plain text; blank lines start a new paragraph)</label><textarea id="body" name="body" maxlength="20000" required></textarea>' +
    '<p>The footer with the unsubscribe link and postal address is added automatically.</p>' +
    '<p><button class="secondary" type="submit" name="action" value="test">Send test to me</button></p>' +
    (liveAllowed
      ? '<label><input type="checkbox" name="confirm_live" value="yes" required> Send this issue to all ' + c.confirmed + ' confirmed subscribers.</label><p><button type="submit" name="action" value="live">Send to subscribers</button></p>'
      : '<p class="note">Sending to subscribers is not available yet:<br>' + blockers.map(escapeHtml).join('<br>') + '</p>') +
    '</form>' +
    '<h2>Recent sends</h2><table><tr><th>Subject</th><th>Mode</th><th>When</th><th>Sent</th><th>Failed</th></tr>' + (issueRows || '<tr><td colspan="5">None yet</td></tr>') + '</table>';
  return page(200, 'Newsletter', body);
}

async function deliver(env, config, db, { issueId, email, subscriberId, subject, body, test, now }) {
  const unsub = SITE + '/newsletter/unsubscribe?token=' + encodeURIComponent(await unsubscribeToken(config.secret, subscriberId));
  const mail = buildIssueEmail(config, { subject, body, unsubUrl: unsub, test });
  const headers = {
    'List-Unsubscribe': '<https://shecodesokc.com/newsletter/unsubscribe?token=' + encodeURIComponent(await unsubscribeToken(config.secret, subscriberId)) + '>, <mailto:' + config.from + '?subject=unsubscribe>',
    'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click',
    'List-Id': 'SheCodesOKC Newsletter <newsletter.shecodesokc.com>',
  };
  const claim = await db.prepare("INSERT INTO newsletter_deliveries (issue_id, email, state, updated_at) VALUES (?, ?, 'sending', ?) ON CONFLICT(issue_id, email) DO UPDATE SET state = 'sending', updated_at = excluded.updated_at WHERE newsletter_deliveries.state = 'failed'")
    .bind(issueId, email, now).run();
  if (claim.meta?.changes !== 1) return 'skipped';
  const result = await sendMail(config, { kind: test ? 'test' : 'issue', to: email, headers, ...mail });
  await db.prepare('UPDATE newsletter_deliveries SET state = ?, error_code = ?, updated_at = ? WHERE issue_id = ? AND email = ?')
    .bind(result.ok ? 'sent' : 'failed', result.ok ? null : String(result.code || 'failed').slice(0, 80), Date.now(), issueId, email).run();
  return result.ok ? 'sent' : 'failed';
}

async function handleAdminPost(request, env, db, user, now) {
  const config = newsletterConfig(env);
  const form = await readForm(request);
  if (!form) return page(415, 'Unsupported form format', '<p>Use the newsletter page form.</p>');
  const action = form.get('action');
  const subject = String(form.get('subject') || '').trim();
  const body = String(form.get('body') || '').replace(/\r\n/g, '\n').trim();
  if (!subject || subject.length > 150 || /[\u0000-\u001F\u007F]/.test(subject) || !body || body.length > 20000) {
    return adminHtml(env, db, 'Add a subject (up to 150 characters) and a message.');
  }
  if (!config.mailer || !config.secret) return adminHtml(env, db, 'The newsletter mailer is not connected, so nothing was sent.');

  if (action === 'test') {
    const to = normalizeEmail(user.email);
    const issueId = crypto.randomUUID();
    await db.prepare("INSERT INTO newsletter_issues (id, subject, body, mode, created_by, created_at) VALUES (?, ?, ?, 'test', ?, ?)").bind(issueId, subject, body, to, now).run();
    let sent = 0, failed = 0;
    const targets = new Map();
    const own = await db.prepare('SELECT id, unsubscribe_token_hash FROM newsletter_subscribers WHERE email = ?').bind(to).first();
    targets.set(to, own ? own.id : null);
    for (const extra of config.testAllowlist) {
      const row = await db.prepare('SELECT id FROM newsletter_subscribers WHERE email = ? AND is_test = 1').bind(extra).first();
      if (row) targets.set(extra, row.id);
    }
    for (const [email, existingId] of targets) {
      let subscriberId = existingId;
      if (!subscriberId) {
        // Give the organizer an unsubscribe link that works, without adding them as a subscriber.
        subscriberId = 'test-' + (await sha256(email)).slice(0, 24);
      }
      const r = await deliver(env, config, db, { issueId, email, subscriberId, subject, body, test: true, now });
      if (r === 'sent') sent++; else if (r === 'failed') failed++;
    }
    await db.prepare('UPDATE newsletter_issues SET finished_at = ?, sent_count = ?, failed_count = ? WHERE id = ?').bind(Date.now(), sent, failed, issueId).run();
    return adminHtml(env, db, 'Test issue: ' + sent + ' sent, ' + failed + ' failed. Recipients: ' + escapeHtml([...targets.keys()].join(', ')) + '.');
  }

  if (action === 'live') {
    if (!config.sendEnabled) return adminHtml(env, db, 'Sending to subscribers is switched off. Nothing was sent.');
    if (!config.postalAddress) return adminHtml(env, db, 'Set the postal address before sending to subscribers. Nothing was sent.');
    if (form.get('confirm_live') !== 'yes') return adminHtml(env, db, 'Tick the confirmation box to send to subscribers. Nothing was sent.');
    const issueId = (await sha256('issue:' + subject + '\n' + body)).slice(0, 32);
    await db.prepare("INSERT OR IGNORE INTO newsletter_issues (id, subject, body, mode, created_by, created_at) VALUES (?, ?, ?, 'live', ?, ?)").bind(issueId, subject, body, normalizeEmail(user.email), now).run();
    const { results } = await db.prepare("SELECT id, email FROM newsletter_subscribers WHERE status = 'confirmed' AND is_test = 0 ORDER BY confirmed_at LIMIT 500").all();
    let sent = 0, failed = 0;
    for (const s of results || []) {
      const r = await deliver(env, config, db, { issueId, email: s.email, subscriberId: s.id, subject, body, test: false, now });
      if (r === 'sent') sent++; else if (r === 'failed') failed++;
    }
    await db.prepare('UPDATE newsletter_issues SET finished_at = ?, sent_count = sent_count + ?, failed_count = ? WHERE id = ?').bind(Date.now(), sent, failed, issueId).run();
    return adminHtml(env, db, 'Issue sent: ' + sent + ' delivered to the mail service, ' + failed + ' failed. People who already got this issue were skipped.');
  }
  return adminHtml(env, db, 'Choose Send test to me or Send to subscribers.');
}

export async function handleNewsletterAdmin(request, env, now = Date.now()) {
  const db = env.FORMS_DB;
  if (!db?.prepare) return page(503, 'Newsletter is unavailable', '<p>Please try again later.</p>');
  const user = await currentUser(db, request, now);
  if (!user) return page(401, 'Sign in required', '<p>Sign in with an organizer account, then open this page again.</p>');
  if (!isOrganizer(user, env)) return page(403, 'Organizers only', '<p>This page is for organizers.</p>');
  try {
    if (request.method === 'GET') return await adminHtml(env, db);
    if (request.method === 'POST') {
      if (!sameOrigin(request)) return page(403, 'Please use the website', '<p>Open this page on the website and try again.</p>');
      return await handleAdminPost(request, env, db, user, now);
    }
  } catch {
    return page(503, 'Newsletter is unavailable', '<p>The newsletter tables may not be set up yet.</p>');
  }
  return page(405, 'Method not allowed', '<p>Use the newsletter page.</p>', { Allow: 'GET, POST' });
}
