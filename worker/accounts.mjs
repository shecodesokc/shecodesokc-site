import { projectAdminHtml, reviewProject } from './projects.mjs';
import { queueNotification } from './notify.mjs';

// Email + password accounts stored in D1.
// Password auth avoids a mail provider: Cloudflare Email Service needs a verified
// sending domain and, for arbitrary recipients, a paid plan. PBKDF2-SHA-256 with a
// server-side pepper and a modest iteration count fits the Workers CPU limit.
// Online guessing is slowed by the D1 attempt counters. Session cookies are HttpOnly
// and only the SHA-256 hash of the token is stored.

const ITERATIONS = 20000;
const DAY = 86_400_000;
const SESSION_MS = 30 * DAY;
const encoder = new TextEncoder();
const styles = new Set(['in-person', 'hybrid', 'remote', 'any']);

function json(status, body, extraHeaders = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      ...extraHeaders,
    },
  });
}

function html(status, title, message, extraHeaders = {}) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | SheCodesOKC</title><style>body{background:#0B0B0F;color:#B9B5C1;font:16px/1.6 system-ui,sans-serif;max-width:44rem;margin:8vh auto;padding:1.5rem}h1{color:#fff;line-height:1.15}a{color:#FF6CAC}a:focus-visible{outline:3px solid #F2B705;outline-offset:3px}</style><main><h1>${title}</h1><p>${message}</p><p><a href="/work/me">Return to your profile</a></p></main></html>`, {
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

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function wantsHtml(request) {
  return !/application\/json/i.test(request.headers.get('Content-Type') || '');
}

function fail(request, status, title, message, extraHeaders = {}) {
  if (wantsHtml(request) && request.headers.get('Content-Type')) return html(status, title, message, extraHeaders);
  return json(status, { error: message }, extraHeaders);
}

function clientIp(request) {
  const supplied = request.headers.get('CF-Connecting-IP');
  if (supplied && supplied.length <= 64 && /^[0-9a-f:.]+$/i.test(supplied)) return supplied;
  try {
    const host = new URL(request.url).hostname;
    if (host === 'localhost' || host === '127.0.0.1' || host === '[::1]') return '127.0.0.1';
  } catch { /* Ignore malformed URLs. */ }
  return null;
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

async function readLimited(request, max) {
  const declared = request.headers.get('Content-Length');
  if (declared !== null && (!/^\d+$/.test(declared) || Number(declared) > max)) throw new Error('size');
  if (!request.body) return '';
  const reader = request.body.getReader();
  const chunks = [];
  let bytes = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > max) { await reader.cancel(); throw new Error('size'); }
      chunks.push(value);
    }
  } finally { reader.releaseLock(); }
  const joined = new Uint8Array(bytes);
  let offset = 0;
  for (const chunk of chunks) { joined.set(chunk, offset); offset += chunk.byteLength; }
  return new TextDecoder('utf-8', { fatal: true }).decode(joined);
}

async function readPayload(request) {
  const type = request.headers.get('Content-Type') || '';
  const text = await readLimited(request, 16 * 1024);
  if (/application\/json/i.test(type)) {
    const data = JSON.parse(text);
    if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('json');
    return data;
  }
  if (/^application\/x-www-form-urlencoded(?:\s*;\s*charset=utf-8)?$/i.test(type)) {
    return Object.fromEntries(new URLSearchParams(text));
  }
  throw new Error('type');
}

function b64(bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromB64(value) {
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hmac(secret, value) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(value));
  return [...new Uint8Array(signature)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function sha256(value) {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function hashPassword(password, pepper, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const pepperKey = await crypto.subtle.importKey('raw', encoder.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const peppered = new Uint8Array(await crypto.subtle.sign('HMAC', pepperKey, encoder.encode(password)));
  const key = await crypto.subtle.importKey('raw', peppered, 'PBKDF2', false, ['deriveBits']);
  const bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, key, 256));
  return `pbkdf2-sha256$${ITERATIONS}$${b64(salt)}$${b64(bits)}`;
}

async function verifyPassword(password, stored, pepper) {
  const parts = String(stored || '').split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2-sha256' || Number(parts[1]) !== ITERATIONS) return false;
  let salt;
  try { salt = fromB64(parts[2]); } catch { return false; }
  if (salt.byteLength < 8) return false;
  const candidate = await hashPassword(password, pepper, salt);
  return safeEqual(candidate, stored);
}

function emailOf(value) {
  const email = String(value || '').trim().normalize('NFC').toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 254 || /[\u0000-\u001F\u007F]/.test(email)) return null;
  return email;
}

function passwordOf(value) {
  const password = String(value ?? '');
  if (password.length < 10 || password.length > 200 || /[\u0000-\u001F\u007F]/.test(password)) return null;
  return password;
}

function authConfig(env) {
  if (!env.FORMS_DB?.prepare) return null;
  if (typeof env.AUTH_PEPPER !== 'string' || env.AUTH_PEPPER.length < 32) return null;
  if (typeof env.FORM_RATE_LIMIT_SECRET !== 'string' || env.FORM_RATE_LIMIT_SECRET.length < 32) return null;
  const admins = String(env.ADMIN_EMAILS || '').split(',').map((item) => item.trim().toLowerCase()).filter(Boolean);
  return { pepper: env.AUTH_PEPPER, secret: env.FORM_RATE_LIMIT_SECRET, admins };
}

function isOrganizer(user, config) {
  // Email is not verified at signup, so the allowlist alone must not grant access.
  return Boolean(user && Number(user.is_admin) === 1 && config.admins.includes(user.email));
}

function cookie(name, value, request, maxAge) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : '';
  return `${name}=${value}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function readCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  for (const part of header.split(';')) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    if (trimmed.slice(0, eq) === name) return trimmed.slice(eq + 1);
  }
  return '';
}

async function cleanup(db, now) {
  await db.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now).run();
  await db.prepare('DELETE FROM auth_attempts WHERE created_at <= ?').bind(now - 2 * DAY).run();
  try { await db.prepare('DELETE FROM form_submissions WHERE expires_at <= ?').bind(now).run(); } catch { /* Forms table is created by an earlier migration. */ }
}

async function allowAttempt(db, secret, ip, now) {
  const dayStart = Math.floor(now / DAY) * DAY;
  const today = await hmac(secret, `auth:${dayStart}:${ip}`);
  const yesterday = await hmac(secret, `auth:${dayStart - DAY}:${ip}`);
  await db.prepare('INSERT INTO auth_attempts (id, client_hash, created_at) VALUES (?, ?, ?)').bind(crypto.randomUUID(), today, now).run();
  const recent = await db.prepare('SELECT count(*) AS n FROM auth_attempts WHERE client_hash IN (?, ?) AND created_at >= ?').bind(today, yesterday, now - 600_000).first();
  const daily = await db.prepare('SELECT count(*) AS n FROM auth_attempts WHERE client_hash = ? AND created_at >= ?').bind(today, dayStart).first();
  return Number(recent?.n || 0) <= 8 && Number(daily?.n || 0) <= 30;
}

async function currentUser(db, request, now) {
  const token = readCookie(request, 'sc_session');
  if (!/^[A-Za-z0-9_-]{40,80}$/.test(token)) return null;
  const tokenHash = await sha256(token);
  return db.prepare(`SELECT users.id AS id, users.email AS email, users.is_admin AS is_admin FROM sessions
    JOIN users ON users.id = sessions.user_id
    WHERE sessions.token_hash = ? AND sessions.expires_at > ?`).bind(tokenHash, now).first();
}

async function startSession(db, userId, request, now) {
  const token = b64(crypto.getRandomValues(new Uint8Array(32))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
  await db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').bind(await sha256(token), userId, now, now + SESSION_MS).run();
  return cookie('sc_session', token, request, SESSION_MS / 1000);
}

function textField(value, max, required, multiline = false) {
  const text = String(value ?? '').trim().normalize('NFC');
  if (!text) return required ? { error: 'Add your name and headline before saving.' } : { value: null };
  const controls = multiline ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/ : /[\u0000-\u001F\u007F]/;
  if (text.length > max || controls.test(text)) return { error: 'Please check the length of each field.' };
  return { value: text };
}

function linkField(value, max) {
  const text = String(value ?? '').trim();
  if (!text) return { value: null };
  if (text.length > max || /[\u0000-\u001F\u007F]/.test(text) || /^javascript:/i.test(text)) return { error: 'Please check the profile links.' };
  return { value: text };
}

function profileFromRow(row) {
  if (!row) return null;
  return {
    name: row.name,
    headline: row.headline,
    looking_for: row.looking_for,
    skills: row.skills,
    location: row.location,
    work_style: row.work_style,
    contact_email: row.contact_email,
    linkedin: row.linkedin,
    github: row.github,
    website: row.website,
    visible: row.visible === 1 || row.visible === true,
    updated_at: row.updated_at,
  };
}

function validateProfile(input) {
  const name = textField(input.name, 80, true);
  const headline = textField(input.headline, 120, true);
  if (name.error || headline.error) return { error: 'Add your name and headline before saving.' };
  const looking = textField(input.looking_for, 400, false, true);
  const skills = textField(input.skills, 300, false);
  const location = textField(input.location, 80, false);
  const contact = textField(input.contact_email, 120, false);
  const linkedin = linkField(input.linkedin, 200);
  const github = linkField(input.github, 200);
  const website = linkField(input.website, 200);
  for (const field of [looking, skills, location, contact, linkedin, github, website]) {
    if (field.error) return { error: field.error };
  }
  if (contact.value && !emailOf(contact.value)) return { error: 'Enter a valid contact email, or leave it blank.' };
  const workStyle = styles.has(input.work_style) ? input.work_style : 'any';
  const visible = input.visible === true || input.visible === 'yes' || input.visible === 'on' || input.visible === 1 || input.visible === '1';
  return {
    row: {
      name: name.value, headline: headline.value, looking_for: looking.value, skills: skills.value,
      location: location.value, work_style: workStyle, contact_email: contact.value ? emailOf(contact.value) : null,
      linkedin: linkedin.value, github: github.value, website: website.value, visible: visible ? 1 : 0,
    },
  };
}

async function saveProfile(db, userId, row, now) {
  await db.prepare(`INSERT INTO work_profiles
    (user_id, name, headline, looking_for, skills, location, work_style, contact_email, linkedin, github, website, visible, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      name = excluded.name, headline = excluded.headline, looking_for = excluded.looking_for,
      skills = excluded.skills, location = excluded.location, work_style = excluded.work_style,
      contact_email = excluded.contact_email, linkedin = excluded.linkedin, github = excluded.github,
      website = excluded.website, visible = excluded.visible, updated_at = excluded.updated_at`)
    .bind(userId, row.name, row.headline, row.looking_for, row.skills, row.location, row.work_style, row.contact_email, row.linkedin, row.github, row.website, row.visible, now).run();
}

function adminPage(submissions, projectsHtml) {
  const blocks = submissions.map((row) => {
    let fields = {};
    try { fields = JSON.parse(row.fields_json); } catch { fields = {}; }
    const items = Object.entries(fields).map(([key, value]) => `<dt>${escapeHtml(key)}</dt><dd>${escapeHtml(value)}</dd>`).join('');
    const when = escapeHtml(new Date(row.created_at).toISOString());
    return `<article><h2>${escapeHtml(row.form_name)}</h2><p>${when}</p><dl>${items || '<dd>No readable fields</dd>'}</dl></article>`;
  }).join('');
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Form submissions | SheCodesOKC</title><style>body{background:#0B0B0F;color:#B9B5C1;font:16px/1.6 system-ui,sans-serif;max-width:52rem;margin:4vh auto;padding:1.5rem}h1,h2{color:#fff;line-height:1.15}a{color:#FF6CAC}a:focus-visible,button:focus-visible{outline:3px solid #F2B705;outline-offset:3px}article{border-top:1px solid #2E2E3A;padding:1rem 0}dt{font-weight:700;color:#fff}dd{margin:0 0 .6rem;white-space:pre-wrap}.review form{display:inline;margin-right:8px}button{min-height:48px;padding:10px 18px;border-radius:999px;border:2px solid transparent;cursor:pointer;font:600 16px/1.2 system-ui,sans-serif}.review form:first-child button{background:#FF6CAC;color:#0B0B0F}.review form:last-child button{background:transparent;color:#fff;border-color:#77717E}</style><main><h1>Form submissions</h1><p>Private organizer view. Form rows are deleted after the retention window. Do not publish this page.</p>${projectsHtml}<h2>Other form submissions</h2>${blocks || '<p>No submissions are stored right now.</p>'}<p><a href="/">Back to the site</a></p></main></html>`, {
    status: 200,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, private',
      'X-Content-Type-Options': 'nosniff',
      // same-origin, not no-referrer: no-referrer makes browsers send Origin: null and the review posts fail.
      'Referrer-Policy': 'same-origin',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
      'X-Robots-Tag': 'noindex, nofollow',
    },
  });
}

export async function handleAccount(request, env, ctx = {}, now = Date.now()) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/$/, '') || '/';
  const config = authConfig(env);
  if (!config) return fail(request, 503, 'Accounts are unavailable', 'Accounts are not available yet. Please try again later.', { 'Retry-After': '300' });
  const db = env.FORMS_DB;
  try {
    await cleanup(db, now);
    if (path === '/api/profiles' && request.method === 'GET') {
      const { results } = await db.prepare(`SELECT name, headline, looking_for, skills, location, work_style, contact_email, linkedin, github, website, updated_at
        FROM work_profiles WHERE visible = 1 ORDER BY updated_at DESC LIMIT 200`).all();
      return json(200, { profiles: (results || []).map((row) => profileFromRow({ ...row, visible: 1 })) });
    }

    if (path === '/api/auth/session' && request.method === 'GET') {
      const user = await currentUser(db, request, now);
      if (!user) return json(200, { user: null, admin: false });
      return json(200, { user: { email: user.email }, admin: isOrganizer(user, config) });
    }

    if (path === '/api/profiles/me' && request.method === 'GET') {
      const user = await currentUser(db, request, now);
      if (!user) return json(401, { error: 'Sign in again to change your profile.' });
      const row = await db.prepare('SELECT * FROM work_profiles WHERE user_id = ?').bind(user.id).first();
      return json(200, { profile: profileFromRow(row) });
    }

    if (path === '/admin' && request.method === 'GET') {
      const user = await currentUser(db, request, now);
      if (!user) return html(401, 'Sign in required', 'Sign in with an organizer account, then open this page again.');
      if (!isOrganizer(user, config)) return html(403, 'Organizers only', 'This page is for organizers.');
      const { results } = await db.prepare('SELECT form_name, fields_json, created_at FROM form_submissions ORDER BY created_at DESC LIMIT 100').all();
      let projectsHtml = '<p>Project review is unavailable until the latest database migration is applied.</p>';
      try { projectsHtml = await projectAdminHtml(db); } catch { /* Migration 0003 is not on this database yet. */ }
      return adminPage(results || [], projectsHtml);
    }

    if (!['POST', 'PUT', 'DELETE'].includes(request.method)) return fail(request, 405, 'Method not allowed', 'Use the form on the website.', { Allow: 'GET, POST, PUT, DELETE' });
    if (!sameOrigin(request)) return fail(request, 403, 'Please use the website', 'Open this website and try again from there.');

    if (path === '/api/admin/projects' && request.method === 'POST') {
      const reviewer = await currentUser(db, request, now);
      if (!reviewer) return html(401, 'Sign in required', 'Sign in with an organizer account, then try again.');
      if (!isOrganizer(reviewer, config)) return html(403, 'Organizers only', 'This page is for organizers.');
      return reviewProject(request, db, now);
    }

    if (path === '/api/auth/signout' && request.method === 'POST') {
      const token = readCookie(request, 'sc_session');
      if (/^[A-Za-z0-9_-]{40,80}$/.test(token)) {
        await db.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(token)).run();
      }
      const headers = { 'Set-Cookie': cookie('sc_session', '', request, 0) };
      if (wantsHtml(request)) return new Response(null, { status: 303, headers: { ...headers, Location: '/work/me' } });
      return json(200, { ok: true }, headers);
    }

    if (path === '/api/auth/signup' || path === '/api/auth/signin') {
      if (request.method !== 'POST') return fail(request, 405, 'Method not allowed', 'Use the form on the website.', { Allow: 'POST' });
      const ip = clientIp(request);
      if (!ip) return fail(request, 503, 'Accounts are unavailable', 'Accounts are not available yet. Please try again later.');
      let payload;
      try { payload = await readPayload(request); }
      catch (error) {
        const message = error.message === 'size' ? 'That request is too large.' : 'The form could not be read.';
        return fail(request, error.message === 'size' ? 413 : 400, 'Check the form', message);
      }
      if (!(await allowAttempt(db, config.secret, ip, now))) {
        return fail(request, 429, 'Please wait', 'Please wait a few minutes and try again.', { 'Retry-After': '600' });
      }
      const email = emailOf(payload.email);
      const password = passwordOf(payload.password);
      if (!email) return fail(request, 400, 'Check your email', 'Enter a valid email address.');
      if (!password) return fail(request, 400, 'Check your password', 'Use a password between 10 and 200 characters.');
      if (path === '/api/auth/signup') {
        const existing = await db.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
        if (existing) return fail(request, 409, 'Account already exists', 'An account with that email already exists. Sign in instead.');
        const id = crypto.randomUUID();
        const passwordHash = await hashPassword(password, config.pepper);
        await db.prepare('INSERT INTO users (id, email, password_hash, created_at) VALUES (?, ?, ?, ?)').bind(id, email, passwordHash, now).run();
        queueNotification(env, ctx, { formName: 'signup', fields: { email }, pageUrl: '/work/me', now });
        const headers = { 'Set-Cookie': await startSession(db, id, request, now) };
        if (wantsHtml(request)) return new Response(null, { status: 303, headers: { ...headers, Location: '/work/me' } });
        return json(201, { ok: true, email }, headers);
      }
      const user = await db.prepare('SELECT id, password_hash FROM users WHERE email = ?').bind(email).first();
      const valid = user ? await verifyPassword(password, user.password_hash, config.pepper) : await hashPassword(password, config.pepper).then(() => false);
      if (!user || !valid) return fail(request, 401, 'Sign-in failed', 'The email or password is not right.');
      const headers = { 'Set-Cookie': await startSession(db, user.id, request, now) };
      if (wantsHtml(request)) return new Response(null, { status: 303, headers: { ...headers, Location: '/work/me' } });
      return json(200, { ok: true, email }, headers);
    }

    const user = await currentUser(db, request, now);
    if (!user) return fail(request, 401, 'Sign in required', 'Sign in again to change your profile.');

    if (path === '/api/profiles/me' && request.method === 'DELETE') {
      await db.prepare('DELETE FROM work_profiles WHERE user_id = ?').bind(user.id).run();
      if (wantsHtml(request)) return new Response(null, { status: 303, headers: { Location: '/work/me' } });
      return json(200, { ok: true });
    }
    if (path === '/api/profiles/me' && (request.method === 'POST' || request.method === 'PUT')) {
      let payload;
      try { payload = await readPayload(request); }
      catch (error) {
        const message = error.message === 'size' ? 'That request is too large.' : 'The form could not be read.';
        return fail(request, error.message === 'size' ? 413 : 400, 'Check the form', message);
      }
      const parsed = validateProfile(payload);
      if (parsed.error) return fail(request, 400, 'Check your profile', parsed.error);
      await saveProfile(db, user.id, parsed.row, now);
      queueNotification(env, ctx, { formName: 'profile', fields: { name: parsed.row.name, headline: parsed.row.headline, visible: parsed.row.visible ? 'yes' : 'no' }, pageUrl: '/work/me', now });
      const message = parsed.row.visible ? 'Saved. Your profile is on the public list.' : 'Saved. Your profile is hidden from the public list.';
      if (wantsHtml(request)) return new Response(null, { status: 303, headers: { Location: '/work/me' } });
      return json(200, { ok: true, message, visible: parsed.row.visible === 1 });
    }
    return fail(request, 404, 'Not found', 'That page does not exist.');
  } catch {
    return fail(request, 503, 'Accounts are unavailable', 'Accounts are not available yet. Please try again later.', { 'Retry-After': '300' });
  }
}
