// Private project submissions. Nothing here is published to the site or to social media.
// Screenshots are https links. This worker does not upload files or use R2.
import { boundedBody, clientIp, configuration, hmac, sameOrigin, verifyTurnstile, verifyTimingToken } from './forms.mjs';
import { queueNotification } from './notify.mjs';

const TEN_MINUTES = 600_000;
const DAY = 86_400_000;
const MIN_FILL_TIME_MS = 3000;
const allowedFields = new Set(['name', 'email', 'title', 'link', 'description', 'screenshot', 'social', 'consent', 'website', 'cf-turnstile-response', '_t']);

function page(status, title, message, extraHeaders = {}) {
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${title} | SheCodesOKC</title><style>body{background:#0B0B0F;color:#B9B5C1;font:16px/1.6 system-ui,sans-serif;max-width:44rem;margin:8vh auto;padding:1.5rem}h1{color:#fff;line-height:1.15}a{color:#FF6CAC}a:focus-visible{outline:3px solid #F2B705;outline-offset:3px}p{margin:1.5rem 0}</style><main><h1>${title}</h1><p>${message}</p><p>Use your browser's Back button to review your entries, or <a href="/share">return to the form</a>.</p></main></html>`, {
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

function silentlyAccepted() {
  return page(201, 'Your project is saved', 'Your project is saved for organizer review with status pending. It is not published on the site or on social media.');
}

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

function httpsUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || !url.hostname) return null;
    return url.href;
  } catch {
    return null;
  }
}

function cleanText(value, min, max, multiline = false) {
  const text = String(value || '').trim().normalize('NFC');
  const controls = multiline ? /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/ : /[\u0000-\u001F\u007F]/;
  if (text.length < min || text.length > max || controls.test(text)) return null;
  return text;
}

function emailOf(value) {
  const email = String(value || '').trim().normalize('NFC').toLowerCase();
  if (!/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email) || email.length > 254 || /[\u0000-\u001F\u007F]/.test(email)) return null;
  return email;
}

function socialHandle(value) {
  const text = String(value || '').trim();
  if (!text) return '';
  if (text.length > 40 || !/^@?[A-Za-z0-9._-]+$/.test(text)) return null;
  return text;
}

export function validateProject(params, skipTurnstile = false) {
  for (const [key] of params) {
    if (!allowedFields.has(key) || params.getAll(key).length !== 1) return { error: 'The form contains unsupported or repeated fields.' };
  }
  if (params.get('website')) return { silentDrop: 'honeypot' };
  if (!skipTurnstile && !params.get('cf-turnstile-response')) return { error: 'Please complete the spam check and try again.' };
  const name = cleanText(params.get('name'), 1, 80);
  const email = emailOf(params.get('email'));
  const title = cleanText(params.get('title'), 1, 120);
  const description = cleanText(params.get('description'), 1, 280, true);
  if (!email) return { error: 'Please enter a valid email address.' };
  if (String(params.get('description') || '').trim().normalize('NFC').length > 280) return { error: 'Keep the description to 280 characters.' };
  if (!name || !title || !description) return { error: 'Please check the required fields and length limits.' };
  const link = httpsUrl(String(params.get('link') || '').trim());
  if (!link || link.length > 1000) return { error: 'Add one complete https link to the project, without a username or password.' };
  const screenshotRaw = String(params.get('screenshot') || '').trim();
  let screenshot = null;
  if (screenshotRaw) {
    screenshot = httpsUrl(screenshotRaw);
    if (!screenshot || screenshot.length > 1000) return { error: 'The optional screenshot must be a complete https link.' };
  }
  const social = socialHandle(params.get('social'));
  if (social === null) return { error: 'Use a short social handle such as @name, or leave it blank.' };
  if (params.get('consent') !== 'yes') return { error: 'Please confirm that organizers may feature this project after review.' };
  return {
    fields: { name, email, title, link, description, screenshot, social: social || null, consent: 'yes' },
    turnstileResponse: params.get('cf-turnstile-response') || '',
  };
}

export async function handleProject(request, env, ctx = {}, now = Date.now(), fetcher = fetch) {
  if (request.method !== 'POST') return page(405, 'Use the website form', 'This address accepts project submissions only.', { Allow: 'POST' });
  const config = configuration(env);
  if (!config) return page(503, 'The form is unavailable', 'We could not confirm that your project was saved. Please try again later or contact the organizers through Techlahoma Slack.', { 'Retry-After': '300' });
  if (!sameOrigin(request, config.origins)) return page(403, 'Please use the website form', 'Open the form on this website and submit it from there.');
  if (!/^application\/x-www-form-urlencoded(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get('Content-Type') || '')) {
    return page(415, 'Unsupported form format', 'Use the ordinary website form. File uploads and JSON submissions are not accepted.');
  }
  let params;
  try { params = new URLSearchParams(await boundedBody(request)); }
  catch (error) { return page(error.message === 'body-size' ? 413 : 400, 'The form could not be read', 'Please shorten your submission and use the website form.'); }

  const data = validateProject(params, !config.turnstileRequired);
  if (data.silentDrop) return silentlyAccepted();
  if (data.error) return page(400, 'Please check your submission', data.error);

  const timingToken = params.get('_t') || '';
  if (timingToken) {
    const timing = await verifyTimingToken(env.FORM_RATE_LIMIT_SECRET, timingToken, now);
    if (timing.valid && timing.elapsed < MIN_FILL_TIME_MS) {
      return silentlyAccepted();
    }
  }

  const ip = clientIp(request);
  if (!ip) return page(503, 'The form is unavailable', 'We could not confirm that your project was saved. Please try again later.', { 'Retry-After': '300' });
  if (config.turnstileRequired) {
    const ok = await verifyTurnstile(data.turnstileResponse, ip, config.turnstileSecret, fetcher);
    if (!ok) return page(400, 'Spam check failed', 'Please complete the spam check and try again. If this keeps happening, contact us through Techlahoma Slack.');
  }
  const dayStart = Math.floor(now / DAY) * DAY;
  const clientHash = await hmac(env.FORM_RATE_LIMIT_SECRET, `project:${dayStart}:${ip}`);
  const priorDayClientHash = await hmac(env.FORM_RATE_LIMIT_SECRET, `project:${dayStart - DAY}:${ip}`);
  const dedupeHash = await hmac(env.FORM_RATE_LIMIT_SECRET, `project-submission:${ip}:${JSON.stringify(data.fields)}`);
  const db = env.FORMS_DB;
  const fields = data.fields;
  try {
    const prior = await db.prepare('SELECT id FROM project_submissions WHERE dedupe_hash = ? AND created_at >= ?').bind(dedupeHash, now - TEN_MINUTES).first();
    if (prior) return page(200, 'Your project is saved', 'Your project is saved for organizer review. It is not published on the site.');
    const id = crypto.randomUUID();
    const result = await db.prepare(`INSERT INTO project_submissions
      (id, status, name, email, title, project_url, description, image_url, social, consent, created_at, client_hash, dedupe_hash)
      SELECT ?, 'pending', ?, ?, ?, ?, ?, ?, ?, 'yes', ?, ?, ?
      WHERE (SELECT count(*) FROM project_submissions WHERE client_hash IN (?, ?) AND created_at >= ?) < 5
        AND (SELECT count(*) FROM project_submissions WHERE client_hash = ? AND created_at >= ?) < 20
        AND (SELECT count(*) FROM project_submissions WHERE created_at >= ?) < 1000
        AND NOT EXISTS (SELECT 1 FROM project_submissions WHERE dedupe_hash = ? AND created_at >= ?)`)
      .bind(id, fields.name, fields.email, fields.title, fields.link, fields.description, fields.screenshot, fields.social, now, clientHash, dedupeHash,
        clientHash, priorDayClientHash, now - TEN_MINUTES, clientHash, dayStart, dayStart, dedupeHash, now - TEN_MINUTES).run();
    if (!result.success) return page(503, 'The form is unavailable', 'We could not confirm that your project was saved. Please try again later.', { 'Retry-After': '300' });
    if (result.meta.changes !== 1) {
      const duplicate = await db.prepare('SELECT id FROM project_submissions WHERE dedupe_hash = ? AND created_at >= ?').bind(dedupeHash, now - TEN_MINUTES).first();
      if (duplicate) return page(200, 'Your project is saved', 'Your project is saved for organizer review. It is not published on the site.');
      return page(429, 'Please try again later', 'The submission limit has been reached. Your project was not saved.', { 'Retry-After': '600' });
    }
    queueNotification(env, ctx, { formName: 'project', fields, pageUrl: '/share', now });
    return page(201, 'Your project is saved', 'Your project is saved for organizer review with status pending. It is not published on the site or on social media.');
  } catch {
    return page(503, 'The form is unavailable', 'We could not confirm that your project was saved. Please try again later.', { 'Retry-After': '300' });
  }
}

export async function projectAdminHtml(db) {
  const { results } = await db.prepare('SELECT id, status, name, email, title, project_url, description, image_url, social, consent, created_at, reviewed_at FROM project_submissions ORDER BY created_at DESC LIMIT 100').all();
  const blocks = (results || []).map((row) => {
    const when = escapeHtml(new Date(row.created_at).toISOString());
    const reviewed = row.reviewed_at ? ` Reviewed ${escapeHtml(new Date(row.reviewed_at).toISOString())}.` : '';
    const actions = ['approved', 'rejected'].map((status) => `<form method="POST" action="/api/admin/projects"><input type="hidden" name="id" value="${escapeHtml(row.id)}"><input type="hidden" name="status" value="${status}"><button type="submit">${status === 'approved' ? 'Approve' : 'Reject'}</button></form>`).join(' ');
    return `<article><h2>${escapeHtml(row.title)}</h2><p>Status: ${escapeHtml(row.status)}.${reviewed} Submitted ${when}.</p><dl><dt>Name</dt><dd>${escapeHtml(row.name)}</dd><dt>Reply email</dt><dd>${escapeHtml(row.email)}</dd><dt>Project link</dt><dd>${escapeHtml(row.project_url)}</dd><dt>Description</dt><dd>${escapeHtml(row.description)}</dd><dt>Screenshot link</dt><dd>${escapeHtml(row.image_url || '')}</dd><dt>Social handle</dt><dd>${escapeHtml(row.social || '')}</dd><dt>Consent</dt><dd>${escapeHtml(row.consent)}</dd></dl><div class="review">${actions}</div></article>`;
  }).join('');
  return `<section><h2>Project submissions</h2><p>These stay private. The reply email is only for organizers. Approve or reject a project here. That does not post it on the site or on social media.</p>${blocks || '<p>No project submissions are stored right now.</p>'}</section>`;
}

export async function reviewProject(request, db, now = Date.now()) {
  const type = request.headers.get('Content-Type') || '';
  let id = '';
  let status = '';
  try {
    const text = await boundedBody(request);
    if (/application\/json/i.test(type)) {
      const data = JSON.parse(text);
      id = String(data.id || '');
      status = String(data.status || '');
    } else if (/^application\/x-www-form-urlencoded(?:\s*;\s*charset=utf-8)?$/i.test(type)) {
      const params = new URLSearchParams(text);
      id = params.get('id') || '';
      status = params.get('status') || '';
    } else {
      return page(415, 'Unsupported form format', 'Use the review buttons on the organizer page.');
    }
  } catch {
    return page(400, 'Check the review', 'The review could not be read.');
  }
  if (!/^[0-9a-f-]{36}$/i.test(id) || !['approved', 'rejected'].includes(status)) {
    return page(400, 'Check the review', 'Choose approve or reject for a stored project.');
  }
  const result = await db.prepare('UPDATE project_submissions SET status = ?, reviewed_at = ? WHERE id = ?').bind(status, now, id).run();
  if (!result.success) return page(503, 'Review unavailable', 'The review was not saved. Please try again.');
  if (result.meta.changes !== 1) return page(404, 'Project not found', 'That project is not in the review list.');
  if (/application\/json/i.test(type)) {
    return new Response(JSON.stringify({ ok: true, status }), {
      status: 200,
      headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store, private' },
    });
  }
  return new Response(null, { status: 303, headers: { Location: '/admin', 'Cache-Control': 'no-store, private' } });
}
