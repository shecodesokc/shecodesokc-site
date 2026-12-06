// Background SMS after a row is already stored. D1 remains the source of truth.
// The text names the form only. It never includes the submitter's fields.
// Missing Twilio settings skip the alert. A Twilio error must not reject the form.

const HOUR = 60 * 60 * 1000;
export const MAX_SMS_ALERTS_PER_HOUR = 10;
const REVIEW_URL = 'https://shecodesokc.com/admin';
const FORM_LABELS = {
  ask: 'Ask',
  job: 'Job',
  volunteer: 'Volunteer',
  newsletter: 'Newsletter',
};

export function alertText(kind) {
  if (kind === 'project') return `SheCodesOKC: new project to review. Review at ${REVIEW_URL}`;
  const label = FORM_LABELS[kind];
  if (!label) return null;
  return `SheCodesOKC: new ${label} form submission. Review at ${REVIEW_URL}`;
}

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function e164(value) {
  return /^\+[1-9]\d{7,14}$/.test(value);
}

export function smsConfig(env) {
  const sid = clean(env?.TWILIO_ACCOUNT_SID);
  const token = clean(env?.TWILIO_AUTH_TOKEN);
  const to = clean(env?.ALERT_SMS_TO);
  const from = clean(env?.TWILIO_FROM_NUMBER);
  const service = clean(env?.TWILIO_MESSAGING_SERVICE_SID);
  if (!/^AC[0-9a-f]{32}$/i.test(sid)) return null;
  if (!/^[\x21-\x7E]{32,128}$/.test(token)) return null;
  if (!e164(to)) return null;
  if (from && !e164(from)) return null;
  if (service && !/^MG[0-9a-f]{32}$/i.test(service)) return null;
  if (!from && !service) return null;
  return { sid, token, to, from, service };
}

function logSmsFailure(status) {
  // Fixed text only. Twilio's error body can echo the destination number.
  if (Number.isInteger(status)) console.error('sms alert failed', status);
  else console.error('sms alert failed');
}

async function releaseSlot(db, id) {
  try {
    await db.prepare('DELETE FROM sms_alerts WHERE id = ?').bind(id).run();
  } catch { /* The hourly window drops the row later. */ }
}

export async function deliverSmsAlert(env, kind, now = Date.now(), fetcher = fetch) {
  const config = smsConfig(env);
  const text = alertText(kind);
  if (!config || !text || !env.FORMS_DB?.prepare) return false;
  const db = env.FORMS_DB;
  let reservedId = null;
  try {
    await db.prepare('DELETE FROM sms_alerts WHERE created_at <= ?').bind(now - HOUR).run();
    const id = crypto.randomUUID();
    const reserved = await db.prepare(`INSERT INTO sms_alerts (id, created_at, kind)
      SELECT ?, ?, ?
      WHERE (SELECT count(*) FROM sms_alerts WHERE created_at > ?) < ?`)
      .bind(id, now, kind, now - HOUR, MAX_SMS_ALERTS_PER_HOUR).run();
    if (!reserved?.success || reserved.meta?.changes !== 1) return false;
    reservedId = id;
    const params = new URLSearchParams({ To: config.to, Body: text });
    if (config.from) params.set('From', config.from);
    if (config.service) params.set('MessagingServiceSid', config.service);
    const response = await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(config.sid)}/Messages.json`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: `Basic ${btoa(`${config.sid}:${config.token}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params,
    });
    try { await response.body?.cancel(); } catch { /* Do not read a body that may contain the phone number. */ }
    if (!response.ok) {
      await releaseSlot(db, reservedId);
      logSmsFailure(response.status);
      return false;
    }
    return true;
  } catch {
    if (reservedId) await releaseSlot(db, reservedId);
    logSmsFailure();
    return false;
  }
}

export function scheduleSmsAlert(ctx, env, kind, now, fetcher = fetch) {
  try {
    if (!smsConfig(env) || !alertText(kind)) return;
    if (typeof ctx?.waitUntil !== 'function') return;
    ctx.waitUntil(deliverSmsAlert(env, kind, now, fetcher).catch(() => {}));
  } catch { /* The submission is already stored. */ }
}
