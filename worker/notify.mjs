// Email notification helper using Cloudflare Email Service.
// Sends a plain-text and HTML email to NOTIFY_EMAIL for every form submission.
// Pages cannot hold a send_email binding, so mail goes through the
// NOTIFY_MAILER service binding to the shecodesokc-notify-mailer Worker, which
// holds the send_email binding. A direct EMAIL binding is also accepted.
// Gated by NOTIFY_ENABLED; skips silently when disabled or no mailer is bound.
// Failures are swallowed so they never break or slow form submissions.

const DEFAULT_RECIPIENT = 'shandaokcwebdev@gmail.com';

function escapeHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[c]);
}

function formatChicagoTime(now = Date.now()) {
  const date = new Date(now);
  try {
    return date.toLocaleString('en-US', {
      timeZone: 'America/Chicago',
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      second: '2-digit',
      hour12: true,
    });
  } catch {
    return date.toISOString();
  }
}

function formatFieldsText(fields) {
  return Object.entries(fields)
    .map(([key, value]) => `${key}: ${String(value ?? '')}`)
    .join('\n');
}

function formatFieldsHtml(fields) {
  return Object.entries(fields)
    .map(([key, value]) => `<tr><th style="text-align:left;padding:4px 8px;vertical-align:top;border-bottom:1px solid #eee">${escapeHtml(key)}</th><td style="padding:4px 8px;vertical-align:top;border-bottom:1px solid #eee">${escapeHtml(String(value ?? '')).replace(/\n/g, '<br>')}</td></tr>`)
    .join('\n');
}

// Adapts the NOTIFY_MAILER service binding to the binding.send() shape.
function serviceMailer(service) {
  return {
    async send(message) {
      const response = await service.fetch('https://shecodesokc-notify-mailer/send', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(message),
      });
      if (!response.ok) throw new Error(`Mailer responded ${response.status}`);
      return true;
    },
  };
}

export function notifyConfig(env) {
  if (env.NOTIFY_ENABLED !== 'true') return null;
  const recipient = env.NOTIFY_EMAIL || DEFAULT_RECIPIENT;
  const from = env.NOTIFY_FROM;
  if (!from) return null;
  if (env.EMAIL?.send) return { binding: env.EMAIL, recipient, from };
  if (typeof env.NOTIFY_MAILER?.fetch === 'function') {
    return { binding: serviceMailer(env.NOTIFY_MAILER), recipient, from };
  }
  return null;
}

export async function sendNotification(config, { formName, fields, pageUrl, now = Date.now() }) {
  if (!config) return false;
  const { binding, recipient, from } = config;
  const timestamp = formatChicagoTime(now);
  const subject = `[SheCodesOKC] New ${formName} submission`;
  const text = `Form: ${formName}
Submitted: ${timestamp}
Page: ${pageUrl}

Fields:
${formatFieldsText(fields)}
`;
  const html = `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"></head>
<body style="font-family:system-ui,sans-serif;max-width:600px;margin:20px auto;color:#333">
<h2 style="color:#0B0B0F;border-bottom:2px solid #FF6CAC;padding-bottom:8px">New ${escapeHtml(formName)} submission</h2>
<p><strong>Submitted:</strong> ${escapeHtml(timestamp)}</p>
<p><strong>Page:</strong> <a href="${escapeHtml(pageUrl)}">${escapeHtml(pageUrl)}</a></p>
<table style="width:100%;border-collapse:collapse;margin-top:16px">
${formatFieldsHtml(fields)}
</table>
<p style="margin-top:24px;font-size:0.85em;color:#666">This email was sent automatically by the SheCodesOKC website.</p>
</body>
</html>`;

  await binding.send({
    from: { email: from, name: 'SheCodesOKC Forms' },
    to: [{ email: recipient }],
    subject,
    text,
    html,
  });
  return true;
}

export function queueNotification(env, ctx, { formName, fields, pageUrl, now = Date.now() }) {
  const config = notifyConfig(env);
  if (!config) return;
  if (typeof ctx?.waitUntil !== 'function') return;
  ctx.waitUntil(
    sendNotification(config, { formName, fields, pageUrl, now }).catch(() => {})
  );
}

export { escapeHtml, formatChicagoTime, DEFAULT_RECIPIENT };
