# Deploy shecodesokc.com on Cloudflare Pages

The live site is the Pages project **shecodesokc-review** in account **654112d81f87fe7574bf151b1e730ddc**.

- Production: https://shecodesokc.com
- Pages hostname: https://shecodesokc-review.pages.dev

This repository does not deploy itself. An organizer with access to that account has to run the steps below. Do them in order. Deploying the code before the database and secrets exist turns the forms on in the browser, then the server answers that it could not save anything.

## What runs where

- Astro builds static pages into `dist/`.
- `functions/` is the Pages Functions API. It stores form submissions, accounts, sessions, and work profiles in one private D1 database.
- Public forms are ask, job, volunteer, and newsletter. They POST to `/api/forms` without JavaScript.
- Accounts use email and a password. Passwords are hashed with PBKDF2-SHA-256 (20,000 iterations) after an HMAC pepper, so a database copy is not enough to crack them. The iteration count stays inside a small Worker CPU budget. Sessions are random tokens in an HttpOnly, SameSite=Lax cookie. Only the SHA-256 hash of the token is stored. The cookie is marked Secure on HTTPS.
- Password sign-in is used instead of email magic links because magic links need a working mail provider. Cloudflare Email Service still needs a verified sending domain, and mail to arbitrary recipients needs the Workers Paid plan. This site can create accounts, sign in, and sign out with no mail vendor.
- Organizers open `/admin` only after two checks. Their email must be listed in `ADMIN_EMAILS`, and `users.is_admin` must be `1`. Signup does not verify email and does not set that flag. Grant it with the D1 command in step 4. There is no new mail secret. Cloudflare Email Service needs a verified sending domain, so this fix does not send a confirmation message.
- Spam controls on every public form: a hidden honeypot field, per-IP and daily D1 rate limits, and Cloudflare Turnstile when `TURNSTILE_SECRET_KEY` is set. Turnstile needs JavaScript. Leave the secret unset if no-JavaScript submissions must still succeed. The honeypot and rate limits stay on either way.
- After a form or project row is saved, the function can send one SMS through Twilio. The text names the form only and links to https://shecodesokc.com/admin. It does not include the name, email, or message. Honeypot, rate limit, origin, and validation rejections do not send a text. If the Twilio secrets are unset, nothing is sent and the form still saves. D1 remains the copy of the submission.
- There is no analytics and no access log of visitor personal data. The Worker does not log emails, messages, passwords, IP addresses, or the alert phone number. Rate limits store an HMAC of the IP, not the IP itself. An SMS failure logs the fixed words "sms alert failed" and, when Twilio answered, the HTTP status.
- Old form rows are deleted when a later form, account, or admin request runs, using `FORM_RETENTION_DAYS` (30 by default, allowed range 1 to 90). Expired sessions and old sign-in attempts are deleted the same way.

The current live HTML still contains an injected banner, "Design preview. Forms and account features are disabled.", and it disables the form controls. That markup is not in this source. Publishing this build replaces those files. If the banner is still there after a successful Pages deploy, delete any zone Snippet or extra Worker route that injects it. This source has no banner and does not set `data-preview-disabled`.

Supabase is not used by the pages anymore. `supabase/` is leftover reference SQL. Do not create a Supabase project for this launch.

## API token permissions

Create a custom token at https://dash.cloudflare.com/profile/api-tokens for account `654112d81f87fe7574bf151b1e730ddc` only. Do not use the global API key. Do not grant DNS edit. The "Edit Cloudflare Workers" template is the wrong scope for this Pages project.

| Permission | Why |
| --- | --- |
| Account / Cloudflare Pages / Edit | Deploy `shecodesokc-review`, set Pages secrets, attach the D1 binding |
| Account / D1 / Edit | Create `shecodesokc-forms` and apply migrations |
| Account / Turnstile / Edit | Create the widget. Skip this permission if you create the widget while signed into the dashboard instead |

User / Memberships / Read is only needed if Wrangler has to discover the account id. You already have the account id, so you can leave it off and pass `--account-id` or `CLOUDFLARE_ACCOUNT_ID`.

## 1. D1 database

The live database already exists. `wrangler.jsonc` binds `FORMS_DB` to `shecodesokc-forms` with database id `95386b12-d60e-4958-b0f2-afd898460a12`. Do not create a second database.

The original create command, if you ever need it on a new account, is:

```sh
npx wrangler d1 create shecodesokc-forms --account-id 654112d81f87fe7574bf151b1e730ddc
```

## 2. Apply migrations

Migrations live in `worker/migrations/`:

- `0001_forms.sql` creates `form_submissions`
- `0002_accounts.sql` creates `users`, `sessions`, `work_profiles`, and `auth_attempts`
- `0003_projects.sql` creates `project_submissions`
- `0004_admin.sql` adds `users.is_admin`, default `0`
- `0005_sms_alerts.sql` creates `sms_alerts`, the hourly SMS cap. Apply it before deploying the SMS change. The form still saves if this table is missing, and the text is skipped.

```sh
npx wrangler d1 migrations apply shecodesokc-forms --remote --account-id 654112d81f87fe7574bf151b1e730ddc
```

Check the tables:

```sh
npx wrangler d1 execute shecodesokc-forms --remote --account-id 654112d81f87fe7574bf151b1e730ddc --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"
```

Expected tables: `auth_attempts`, `form_submissions`, `project_submissions`, `sessions`, `sms_alerts`, `users`, `work_profiles`.

`project_submissions` is not part of the 30-day form purge. A row stays `pending` until an organizer approves or rejects it at `/admin`. That review does not publish the project. The `email` column is for an organizer reply and is not shown on a public page. `image_url` is an https screenshot link. No R2 bucket is used, because file upload would need a new bucket, a binding, and upload scanning that this form does not have.

## 3. Create the Turnstile widget

In the dashboard: Turnstile, Add widget.

- Widget name: `shecodesokc`
- Hostnames: `shecodesokc.com` and `shecodesokc-review.pages.dev`
- Mode: Managed

Keep the secret key for the next step. The site key is public. Put it in the GitHub Actions variable `PUBLIC_TURNSTILE_SITE_KEY` and rebuild. The static pages only include the widget when that variable is present at build time.

You can skip Turnstile and rely on the honeypot plus rate limits. Do that by leaving `TURNSTILE_SECRET_KEY` and `PUBLIC_TURNSTILE_SITE_KEY` unset. Do not put Cloudflare's dummy testing secrets on the live project. The dummy pass secret `1x0000000000000000000000000000000AA` accepts every token.

## 4. Set Pages secrets

Generate two different values, each at least 32 characters:

```sh
openssl rand -base64 32
```

From the repository root, with the real `database_id` already saved in `wrangler.jsonc`:

```sh
printf '%s' 'the-first-generated-value' | npx wrangler pages secret put FORM_RATE_LIMIT_SECRET --project-name shecodesokc-review
printf '%s' 'the-second-generated-value' | npx wrangler pages secret put AUTH_PEPPER --project-name shecodesokc-review
printf '%s' 'organizer@example.com' | npx wrangler pages secret put ADMIN_EMAILS --project-name shecodesokc-review
```

`ADMIN_EMAILS` is a comma-separated allowlist of organizer emails, lowercase is fine. Creating an account with one of those emails does not make it an organizer. After that person has signed up, grant admin for that exact row:

```sh
npx wrangler d1 execute shecodesokc-forms --remote --account-id 654112d81f87fe7574bf151b1e730ddc --command "UPDATE users SET is_admin = 1 WHERE email = 'organizer@example.com'"
```

Replace the email with the real organizer address. Apply migration `0004_admin.sql` before this update. To remove access, set `is_admin` back to `0` or remove the email from `ADMIN_EMAILS`. Both have to match. No email-verification secret or binding was added.

If you are using Turnstile:

```sh
printf '%s' 'the-turnstile-secret-key' | npx wrangler pages secret put TURNSTILE_SECRET_KEY --project-name shecodesokc-review
```

Optional webhook notifications (metadata only, no message body) also need `FORM_NOTIFICATION_URL` and `FORM_NOTIFICATION_TOKEN`, and `FORM_NOTIFICATION_MODE` set to `webhook` in `wrangler.jsonc`. The default is `manual`, which means organizers read `/admin` or D1.

SMS alerts are also optional. Leave them unset and forms keep working with no texts. To turn them on, set these Pages secrets. `TWILIO_FROM_NUMBER` and `TWILIO_MESSAGING_SERVICE_SID` are alternatives: set the From number, the messaging service, or both. Phone numbers are E.164, such as `+14055550100`. The Account SID starts with `AC`. A messaging service SID starts with `MG`.

```sh
printf '%s' 'ACxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' | npx wrangler pages secret put TWILIO_ACCOUNT_SID --project-name shecodesokc-review
printf '%s' 'your-auth-token' | npx wrangler pages secret put TWILIO_AUTH_TOKEN --project-name shecodesokc-review
printf '%s' '+14055550100' | npx wrangler pages secret put TWILIO_FROM_NUMBER --project-name shecodesokc-review
printf '%s' '+14055550199' | npx wrangler pages secret put ALERT_SMS_TO --project-name shecodesokc-review
```

`ALERT_SMS_TO` is the organizer's mobile number. `TWILIO_FROM_NUMBER` is the Twilio sender. Optional, instead of or in addition to the From number:

```sh
printf '%s' 'MGxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx' | npx wrangler pages secret put TWILIO_MESSAGING_SERVICE_SID --project-name shecodesokc-review
```

The text is sent in the background after the row is stored. A slow or failed Twilio call does not change the visitor's receipt. At most 10 accepted texts are sent per rolling hour, across forms and projects together. A failed Twilio response does not use one of those 10. The cap is stored in `sms_alerts` and does not contain the phone number or the submission. These are the only message bodies:

- `SheCodesOKC: new Ask form submission. Review at https://shecodesokc.com/admin`
- `SheCodesOKC: new Job form submission. Review at https://shecodesokc.com/admin`
- `SheCodesOKC: new Volunteer form submission. Review at https://shecodesokc.com/admin`
- `SheCodesOKC: new Newsletter form submission. Review at https://shecodesokc.com/admin`
- `SheCodesOKC: new project to review. Review at https://shecodesokc.com/admin`

US carrier rules, from Twilio's current messaging docs: a trial account can text only verified numbers, and trial traffic uses Twilio's templates or a trial prefix, so this exact wording may not be delivered until the account is upgraded. A paid US 10-digit long code has to be registered for A2P 10DLC or carriers block it (Twilio error 30034), and blocked attempts can still be billed. A toll-free number cannot text the US or Canada until toll-free verification is approved. Register the campaign or the toll-free number before relying on these alerts. See [trial accounts](https://www.twilio.com/docs/messaging/guides/how-to-use-your-free-trial-account), [A2P 10DLC](https://www.twilio.com/docs/messaging/compliance/a2p-10dlc), and [toll-free verification](https://www.twilio.com/docs/messaging/compliance/toll-free/console-onboarding).

Confirm the names:

```sh
npx wrangler pages secret list --project-name shecodesokc-review
```

## 5. Attach the D1 binding to the Pages project

`wrangler pages deploy` uploads the `FORMS_DB` binding from `wrangler.jsonc` when `database_id` is the real id. You can also set it in the dashboard:

Workers & Pages, `shecodesokc-review`, Settings, Functions, D1 database bindings.

- Variable name: `FORMS_DB`
- Database: `shecodesokc-forms`

Production and Preview should both use this database, or Preview should use a separate database you created on purpose. Do not point Preview at an unrelated existing database.

Plaintext vars (`FORMS_ENABLED`, `FORM_ALLOWED_ORIGINS`, `FORM_NOTIFICATION_MODE`, `FORM_RETENTION_DAYS`) are also in `wrangler.jsonc` and are uploaded on deploy.

## 6. Build and deploy

```sh
npm ci
ASTRO_TELEMETRY_DISABLED=1 npm run build
npx wrangler pages deploy dist --project-name shecodesokc-review --commit-dirty=true
```

If the widget should appear, export `PUBLIC_TURNSTILE_SITE_KEY` before `npm run build`.

The GitHub workflow `.github/workflows/deploy.yml` builds on push to `main` and deploys only when the repository variable `CLOUDFLARE_PREVIEW_DEPLOY_ENABLED` is exactly `true`. It deploys this same Pages project. It does not create the database or set secrets. Replace `database_id` before that variable is turned on.

Repository secrets used by the workflow:

| Name | Kind | Purpose |
| --- | --- | --- |
| `CLOUDFLARE_ACCOUNT_ID` | Secret | `654112d81f87fe7574bf151b1e730ddc` |
| `CLOUDFLARE_API_TOKEN` | Secret | Token from the table above |
| `CLOUDFLARE_PREVIEW_DEPLOY_ENABLED` | Variable | `true` only after steps 1 to 5 |
| `PUBLIC_TURNSTILE_SITE_KEY` | Variable | Public Turnstile site key, optional |
| `PUBLIC_FORMS_ENABLED` | Variable | Leave unset. Set `false` only to show disabled form buttons again |

`PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_ANON_KEY` are no longer required.

## 7. Check the live site

1. Open https://shecodesokc.com. The yellow "Design preview" banner should be gone, and the form buttons should be usable.
2. Submit one ask, one job, one volunteer form, the footer newsletter request, and one project at `/share`. Each should say the submission was saved. The project receipt says it is pending and not published.
3. Open `/admin` while signed in as an `ADMIN_EMAILS` account, or run a query from [docs/organizer-queries.md](docs/organizer-queries.md). Confirm the rows exist. Approve or reject the project there. That does not post it. Then delete those test rows.
4. Create a personal account at `/work/me`, save a profile, confirm it appears on `/work`, hide it, confirm it disappears, then delete it.
5. Sign out and sign in again.
6. If Turnstile is configured, confirm the widget is visible and a submission without it is rejected.

Delete disposable test profiles and submissions when you are done. Newsletter rows are opt-in requests, not an active mailing list.

## Local development

```sh
npm ci
ASTRO_TELEMETRY_DISABLED=1 npx astro build
```

Create `.dev.vars` in the repository root (it is gitignored):

```
FORM_RATE_LIMIT_SECRET=local-testing-secret-at-least-32-chars!!
AUTH_PEPPER=local-auth-pepper-at-least-32-characters!!
ADMIN_EMAILS=member@example.test
FORM_ALLOWED_ORIGINS=http://localhost:8788,http://127.0.0.1:8788
```

Apply the local database and start Pages:

```sh
npx wrangler d1 migrations apply shecodesokc-forms --local
npx wrangler pages dev dist --port 8788
```

`FORM_ALLOWED_ORIGINS` in `.dev.vars` overrides the production origins for that local process. Do not put the localhost origins in `wrangler.jsonc`.

To exercise Turnstile locally, use Cloudflare's testing site key `1x00000000000000000000AA` at build time and the matching pass secret only inside `.dev.vars`. Rebuild after setting the site key.

## If something fails

| What you see | What to check |
| --- | --- |
| Form says it is unavailable | `FORMS_ENABLED` is `true`, `FORMS_DB` is bound, `FORM_RATE_LIMIT_SECRET` is at least 32 characters, and `FORM_ALLOWED_ORIGINS` lists the exact origin |
| Account page says accounts are not available | `AUTH_PEPPER` is at least 32 characters and migrations through `0004_admin.sql` were applied |
| Spam check failed | The Turnstile site key was present at build time, the secret matches that widget, and the hostnames include the site you are on |
| `/admin` says organizers only | The signed-in email is in `ADMIN_EMAILS` and `users.is_admin` is `1` for that row. Signup alone leaves the flag at `0` |
| Banner still shows after deploy | Confirm the deployment URL is this commit, then remove a zone Snippet or extra Worker that injects the banner |
| The form saved and no text arrived | `0005_sms_alerts.sql` is applied, all of the Twilio secrets above are set, and the sender is a verified toll-free number or a registered A2P 10DLC campaign. A trial account only reaches verified numbers. More than 10 accepted texts in an hour are skipped until the hour passes. The visitor receipt does not mean the text was delivered. |

## Before deploying the admin change

The database id is already in `wrangler.jsonc`. No new secret or binding is required. Apply `0004_admin.sql` before deploying the commit that reads `users.is_admin`. Until that column exists, account session and `/admin` fail closed.

After the organizer signs up with an address in `ADMIN_EMAILS`, set `is_admin` to `1` with the command in step 4. Signup alone does not open `/admin`. Then deploy `dist/` and `functions/` again. No DNS change is required.

## Before deploying SMS alerts

Apply `0005_sms_alerts.sql` to `shecodesokc-forms` before deploying the commit that sends texts. Use the same `wrangler d1 migrations apply` command in step 2. Then set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `ALERT_SMS_TO`, and either `TWILIO_FROM_NUMBER` or `TWILIO_MESSAGING_SERVICE_SID` with the `wrangler pages secret put` commands in step 4. No new binding and no DNS change. Leave the secrets unset to deploy without texts. Do not put the auth token or the phone numbers in `wrangler.jsonc` or in git.
