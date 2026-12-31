# Cloudflare forms: setup and operating notes

## Current status

`worker/forms.mjs` accepts ordinary HTML POSTs at `/api/forms` and stores validated submissions in a dedicated private D1 database before returning a receipt. `worker/projects.mjs` does the same for `/share` at `/api/projects`, in `project_submissions`. Astro pages remain static; no framework or SSR adapter was added. The forms work without JavaScript when enabled. The description counter on `/share` is optional; the 280-character limit is also enforced in the browser with `maxlength` and again on the server.

Project rows start as `pending`. Organizers approve or reject them at `/admin`. That does not post the project. The reply email is shown only on that organizer page. The optional screenshot is an https URL in `image_url`, not an uploaded file and not an R2 object. Project rows are kept out of the 30-day form purge so a pending review is not deleted.

The form buttons are on unless `PUBLIC_FORMS_ENABLED=false` at build time. The Worker still refuses submissions until `FORMS_ENABLED=true`, the `FORMS_DB` binding, and `FORM_RATE_LIMIT_SECRET` are set. See [DEPLOY.md](../DEPLOY.md) for the Pages project `shecodesokc-review`. When `TURNSTILE_SECRET_KEY` is set, each submission must include a Turnstile token, which is checked with Cloudflare's siteverify API. Unit tests use in-memory SQLite and a mocked siteverify response. They do not prove the remote D1 database is configured.

## Owner decisions before activation

1. Which Cloudflare account owns the forms database, and which organizers may read/export/delete submissions?
2. Will organizers review the D1 console manually, or use an authenticated webhook integration for alerts? Which approved recipients and operator own delivery failures?
3. Approve a retention period and clear privacy/consent wording before real personal data is collected. The source proposes 30 days, configurable from 1 to 90. Scheduled deletion depends on the schedule running; backups and exports need separate handling.
4. Choose a newsletter provider with its own confirmation and unsubscribe process. The form stores an explicit opt-in request, not an active subscription. It sends no newsletter or confirmation email.
5. Which exact HTTPS preview/production origins should accept submissions? Public preview, production publication, and DNS changes remain separate authorizations.

## Required configuration

Never commit real secrets. Use an explicitly authorized Cloudflare secret-management flow.

| Setting | Meaning |
|---|---|
| `FORMS_DB` | D1 binding to the dedicated forms database, not Supabase or an unrelated existing database |
| `FORMS_ENABLED` | Literal `true` to accept submissions; defaults to `false` |
| `FORM_ALLOWED_ORIGINS` | Comma-separated exact HTTPS origins, without paths, trailing slashes or wildcards |
| `FORM_RATE_LIMIT_SECRET` | At least 32 characters of securely generated secret entropy for HMACs; do not reuse test fixtures |
| `FORM_RETENTION_DAYS` | Integer 1 to 90; proposed default 30, subject to approval |
| `FORM_NOTIFICATION_MODE` | `manual` for private console review or `webhook` for durable notification attempts |
| `FORM_NOTIFICATION_URL` | Webhook mode only: one operator-configured HTTPS endpoint, never a submitter-controlled URL |
| `FORM_NOTIFICATION_TOKEN` | Webhook mode only: secret bearer token of at least 32 characters |
| `PUBLIC_FORMS_ENABLED` | Separate public build-time UI switch; set to `true` and rebuild only after runtime readiness |

GitHub Actions reads `PUBLIC_FORMS_ENABLED` from a repository variable. It is not a secret and does not configure the runtime switch.

After provisioning is separately authorized, add a `d1_databases` entry in `wrangler.jsonc` with binding `FORMS_DB`, the chosen name, the confirmed database ID, and `migrations_dir: "worker/migrations"`. The checked-in config deliberately contains no real or placeholder database ID. Apply `worker/migrations/0001_forms.sql` only to that confirmed dedicated database, and inspect its table/indexes before enabling forms. The workflow does not provision D1 or apply migrations. Supabase is not touched.

The config routes `/api/forms` and `/api/forms/` to the Worker, binds static files as `ASSETS`, and defines ten-minute maintenance. A future authorized deployment installs this schedule; verify it actually runs. Static requests do not need to invoke the form handler. No production domain/DNS changes are included.

## Acceptance and errors

- New submissions get an HTML `201` only after a successful D1 insert. Identical recent retries get `200` only when the stored record is found. Receipts confirm storage, not email delivery or reply time.
- Newsletter receipts explicitly state that mailing-list enrollment is not confirmed.
- Disabled/missing configuration or database failure returns `503`, not a thank-you redirect.
- Invalid data returns `400`, cross-origin browser requests `403`, unsupported content type `415`, oversize body `413`, and exhausted quota `429`. No submitted values are echoed into response HTML or URLs.
- Error pages support browser Back navigation without JavaScript. `/thanks` explicitly says it is not a receipt and is never used to fake acceptance.
- The build-time UI defaults to disabled buttons and a clear notice. Do not enable it until the runtime is ready.

## Validation and abuse limitations

The handler accepts only URL-encoded bodies with a **64 KiB streamed byte limit**, large enough for the allowed fully percent-encoded Unicode fields. It validates field names, uniqueness, required values, lengths, enum choices, email shape, HTTPS job URLs without credentials, control characters, newsletter consent, and a honeypot. SQL values are bound parameters; stored text is not rendered by the Worker.

An exact allowlisted request origin must match `Origin`, or same-origin `Referer` when older browsers omit Origin. `Sec-Fetch-Site` is checked when provided. These checks help reject cross-site browser submissions; **they do not authenticate users or stop bots that forge headers**.

Cloudflare's trusted `CF-Connecting-IP` is HMACed before storage. No raw IP is stored. Daily client hashes rotate at UTC midnight; the rolling counter also checks the previous day's hash. In the same atomic insert statement the handler enforces:

- At most 5 saved submissions per IP-derived identity over ten minutes, including across midnight.
- At most 20 saved submissions per IP-derived identity per UTC day.
- At most 1,000 saved submissions overall per UTC day.
- Identical content from the same client/form is deduplicated over a rolling ten-minute window, including bucket/midnight boundaries. Later identical submissions may be new records.

The content fingerprint is a separate HMAC retained with its row. Rotating the secret resets counters/deduplication. Shared networks share limits. These controls count saved records, not invalid attempts; they do not prevent distributed abuse or request-cost abuse. Evaluate separately authorized edge/rate rules and operational alerts before launch. Mandatory JavaScript CAPTCHA is deliberately absent to preserve no-JS use.

Do not run behind a different proxy that trusts client-supplied `CF-Connecting-IP`. There is no public read API. Organizers review submissions at `/admin` only when their email is in `ADMIN_EMAILS` and `users.is_admin` is `1`. Signup does not set that flag. The Worker logs no fields, emails, IPs or tokens; review platform logging and least-privilege operator access too. Intended private access is not a claim of a completed security audit.

## Organizer review, export, and retention

Authorized organizers inspect `form_submissions` through their Cloudflare account. `fields_json` holds the fields, `form_name` the workflow, and `created_at`/`expires_at` UTC Unix milliseconds. Jobs still need manual review before publication.

Export only to an authorized private destination. Prefer JSON for initial review. Treat all values as untrusted: if converting to CSV, neutralize spreadsheet-formula prefixes and inspect import settings rather than opening raw user-supplied CSV. Never publish database exports alongside site assets.

Newsletter rows include `consent: "yes"` and the recorded request time. Use the selected provider's confirmation/unsubscribe flow before enrollment; never add job/volunteer contact addresses to the list automatically.

Maintenance deletes rows after `expires_at`; stopped schedules, account issues or broken bindings stop deletion. Observe and monitor maintenance. Exported copies and provider backup retention require their own approved process.

## Optional notification integration

In webhook mode, acceptance and pending notification state are saved in the same row. Background delivery is attempted after storage, with scheduled retries. HTTP requests time out after five seconds and refuse redirects to avoid forwarding the bearer token to a redirected host.

Headers are `Content-Type: application/json`, `Authorization: Bearer <runtime secret>`, and `Idempotency-Key: form-submission-<UUID>`.

The payload contains metadata only:

```json
{
  "event": "form_submission.saved",
  "submissionId": "<UUID>",
  "form": "ask",
  "createdAt": "<ISO timestamp>"
}
```

No names, email addresses or messages are forwarded. The chosen service must authenticate, durably accept/deduplicate by idempotency key, and alert a fixed approved recipient. Recipients never come from user fields. HTTP `2xx` means endpoint acceptance, not inbox delivery or human receipt.

Rows are leased during sending, retried with backoff, and marked `failed` after five attempts. This is at-least-once delivery: crashes after remote acceptance can cause retries, so the receiver must deduplicate. Each ten-minute run retries at most ten eligible rows. An operator must inspect failed/pending rows; no external alerting service is configured here. Cleanup still runs if intake is disabled but its D1 binding remains configured.

## Bot protection layers

The form handler has layered defenses against bot spam:

### 1. Honeypot field

A hidden `website` field (off-screen, `aria-hidden`, `tabindex="-1"`, `autocomplete="off"`) is present on all forms. Real users never see or fill it. If a bot fills this field, the submission is silently accepted (returns 201) without saving to the database, sending confirmation emails or admin notifications. The bot believes it succeeded.

### 2. Timing check

Forms fetch a signed timing token from `/api/forms/token` when the page loads (via JavaScript). This token encodes the page load timestamp with an HMAC signature. When a submission includes this token and the elapsed time is under 3 seconds, the submission is silently dropped (returns 201 without saving). This catches bots that submit instantly.

Users with JavaScript disabled do not get the timing token, so this check is skipped for them. The honeypot and other protections still apply.

### 3. Per-IP newsletter rate limit

Newsletter submissions are limited to 3 per IP address per rolling hour. Submissions over this limit are silently dropped (returns 201). This prevents subscription bombing where bots submit many addresses from a single IP.

Other forms use the existing rate limits (5 per 10 minutes, 20 per day).

### 4. Cloudflare Turnstile (optional)

When configured, Turnstile adds an invisible or managed widget that verifies the user is human. This is the strongest protection but requires configuration.

**To enable Turnstile:**

1. Create a Turnstile widget in the Cloudflare dashboard (Security > Turnstile).
2. Choose "Invisible" or "Managed" mode (not "Non-interactive").
3. Add the allowed domains (e.g., `shecodesokc.com`, `shecodesokc-review.pages.dev`).

4. Set environment variables:

| Variable | Where | Description |
|---|---|---|
| `PUBLIC_TURNSTILE_SITE_KEY` | GitHub repository variable (optional) | The public site key. The workflow has a fallback (`0x4AAAAAAHLV1-B-OrGWY13w`), so only set this if using a different widget |
| `TURNSTILE_SECRET_KEY` | Cloudflare Pages secret | The secret key from your Turnstile widget |

The deploy workflow (`.github/workflows/deploy.yml`) passes `PUBLIC_TURNSTILE_SITE_KEY` to every build automatically. It uses `vars.PUBLIC_TURNSTILE_SITE_KEY` if set, otherwise the hardcoded fallback `0x4AAAAAAHLV1-B-OrGWY13w`. The site key is public and safe to commit.

For the runtime secret, add `TURNSTILE_SECRET_KEY` as a secret in the Cloudflare Pages project (Settings > Environment variables > Add variable > Encrypt). Never commit the secret.

5. Rebuild and deploy. The Turnstile widget will appear on all forms, and submissions without a valid token will be rejected with a clear error message.

**Testing Turnstile locally:**

Use the official test keys for local development:
- Site key: `1x00000000000000000000AA` (always passes)
- Secret key: `1x0000000000000000000000000000000AA` (always passes)
- Secret key: `2x0000000000000000000000000000000AA` (always fails)

These test keys skip the network verification call.

## Verification before launch

1. Run `npm test` and `npm run build`. Unit tests exercise actual SQLite statements through a D1-shaped adapter and mocked requests, not production Cloudflare infrastructure.
2. Review migration, provision only the approved dedicated database, configure origins/secret/review/retention, and verify the real binding. Keep UI disabled until ready.
3. On an authorized isolated preview, submit all four forms without JavaScript. Test invalid fields, repeated requests and deliberate unavailable-storage cases. Verify every saved receipt against a real row.
4. Confirm no public route can read records; review account roles, logging, export access and privacy wording.
5. For webhook mode, use an approved test destination. Verify metadata-only authenticated alerts, idempotency, retries and exhausted failures. No real mail until sending is authorized.
6. Observe maintenance and remove only disposable test data. Configure newsletter enrollment separately.
7. Enable `PUBLIC_FORMS_ENABLED` and rebuild only after these checks. Production/DNS approval and the remaining `DEPLOY.md` gates still apply.
