// Best-effort text after a row is already stored. Never required for a receipt.
// The message names the form only. It must not include the submission or the destination number.
const HOUR_MS = 60 * 60 * 1000;
export const SMS_ALERTS_PER_HOUR = 20;
const REVIEW_URL = 'https://shecodesokc.com/admin';
const FORM_LABELS = { ask: 'Ask', job: 'Job', volunteer: 'Volunteer', newsletter: 'Newsletter' };

function clean(value, max) {
  if (typeof value !== 'string') return '';
  const text = value.trim();
  if (!text || text.length > max || /[^\x21-\x7E]/.test(text)) return '';
  return text;
}

export function alertBody(kind) {
  if (kind === 'project') return `SheCodesOKC: new project to review. Review at ${REVIEW_URL}`;
  const label = FORM_LABELS[kind];
  if (!label) return '';
  return `SheCodesOKC: new ${label} form submission. Review at ${REVIEW_URL}`;
}

export function smsConfig(env) {
  const sid = clean(env.TWILIO_ACCOUNT_SID, 34);
  const token = clean(env.TWILIO_AUTH_TOKEN, 128);
  const to = clean(env.ALERT_SMS_TO, 16);
  const from = clean(env.TWILIO_FROM_NUMBER, 16);
  const messagingServiceSid = clean(env.TWILIO_MESSAGING_SERVICE_SID, 34);
  if (!/^AC[0-9a-fA-F]{32}$/.test(sid) || token.length < 32) return null;
  if (!/^\+[1-9]\d{7,14}$/.test(to)) return null;
  const service = /^MG[0-9a-fA-F]{32}$/.test(messagingServiceSid) ? messagingServiceSid : '';
  const fromNumber = /^\+[1-9]\d{7,14}$/.test(from) ? from : '';
  if (!service && !fromNumber) return null;
  if (!env.FORMS_DB?.prepare) return null;
  return { sid, token, to, from: fromNumber, messagingServiceSid: service };
}

export function scheduleSmsAlert(env, ctx, kind, now = Date.now(), fetcher = fetch) {
  if (!smsConfig(env) || !alertBody(kind)) return;
  if (typeof ctx?.waitUntil !== 'function') return;
  try {
    ctx.waitUntil(sendSmsAlert(env, kind, now, fetcher).catch(() => {
      console.error('sms alert failed');
    }));
  } catch {
    // The receipt is already decided. A broken waitUntil must not change it.
  }
}

export async function sendSmsAlert(env, kind, now = Date.now(), fetcher = fetch) {
  const config = smsConfig(env);
  const body = alertBody(kind);
  if (!config || !body) return false;
  const db = env.FORMS_DB;
  try {
    await db.prepare('DELETE FROM sms_alerts WHERE created_at < ?').bind(now - 2 * HOUR_MS).run();
    const claim = await db.prepare(`INSERT INTO sms_alerts (created_at, kind)
      SELECT ?, ?
      WHERE (SELECT count(*) FROM sms_alerts WHERE created_at > ?) < ?`)
      .bind(now, kind, now - HOUR_MS, SMS_ALERTS_PER_HOUR).run();
    if (!claim?.success || claim.meta?.changes !== 1) {
      console.error('sms alert skipped: hourly cap');
      return false;
    }
  } catch {
    console.error('sms alert skipped');
    return false;
  }
  try {
    const params = new URLSearchParams({ To: config.to, Body: body });
    if (config.messagingServiceSid) params.set('MessagingServiceSid', config.messagingServiceSid);
    else params.set('From', config.from);
    const response = await fetcher(`https://api.twilio.com/2010-04-01/Accounts/${config.sid}/Messages.json`, {
      method: 'POST',
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
      headers: {
        Authorization: `Basic ${btoa(`${config.sid}:${config.token}`)}`,
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: params,
    });
    const status = response.status;
    try { await response.body?.cancel(); } catch { /* The status is enough. Do not read the provider body. */ }
    if (!response.ok) {
      console.error(`sms alert failed: ${status}`);
      return false;
    }
    return true;
  } catch {
    console.error('sms alert failed');
    return false;
  }
}
