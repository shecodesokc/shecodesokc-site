# Prepare and deploy shecodesokc.org on Cloudflare

## Current status: implementation prepared, services unconfigured

The source targets **Cloudflare Workers Static Assets** with a small D1-backed form endpoint, while keeping Astro static and Supabase for member profiles. No real account, deployed Worker, credentials, database, notification/SMTP service, or DNS change was created. Local tests/builds do not establish deployed readiness; record their current results separately.

**Do not cut over the domain yet.** Form replacements are implemented but disabled until real private D1 storage, runtime settings, organizer review, and retention are configured and verified. Profiles also need verified Supabase configuration and production email delivery.

The commands below are a future operator procedure, not permission to run them. If the active task is source-only or prohibits code execution, stop before installing, building, testing, or publishing. Ask for missing authorization or account access without exposing secrets in chat, files, or logs.

## Hosting design

- Astro pre-renders the site to `dist/`; no Cloudflare adapter, SSR, backend server, or framework rewrite is needed.
- `wrangler.jsonc` serves `dist/` with the no-trailing-slash policy and routes form POSTs to `worker/forms.mjs`. It has no real D1 binding, credentials, notification endpoint, custom domains or production routes. Intake is disabled by default.
- Its provisional name is `shecodesokc-preview`. Confirm that this name is unused in the selected account, or deliberately choose an unused name before deployment. Do not overwrite an unrelated existing Worker.
- `workers_dev: true` means the resulting preview is **public**, not private. Obtain publication authorization before enabling it; use separately authorized access protection if private review is needed.
- `.github/workflows/deploy.yml` tests/builds on pushes to `main`, daily at 11:17 UTC, and manual dispatch. Deployment requires `CLOUDFLARE_PREVIEW_DEPLOY_ENABLED=true`. It does not provision D1 or apply migrations. The Worker config separately defines ten-minute form cleanup/notification retry, to be verified after authorized deployment.
- `netlify.toml` is legacy reference/rollback configuration. Cloudflare does not read it or implement its Forms integration.

References: [static Astro on Workers](https://developers.cloudflare.com/workers/framework-guides/web-apps/astro/#if-you-have-a-static-site), [HTML handling](https://developers.cloudflare.com/workers/static-assets/routing/advanced/html-handling/), [GitHub Actions deployment](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/).

## Prerequisites and access

Confirm these with the owner before external actions. Do not create accounts or replace repositories without authorization.

1. The existing GitHub repository, intended owner, and permission to publish reviewed changes. Do not rename or replace an existing repository as part of this migration.
2. The chosen Cloudflare account and its account ID. Prefer the community's account rather than a departing organizer's personal account.
3. A scoped Cloudflare API token for that account. Start from the official **Edit Cloudflare Workers** template, restrict account resources to the intended account, and retain only permissions needed to deploy this Worker and attach its approved D1 binding. Keep database provisioning/migration authority separate from routine deployment. This preview has no domain routes: do not grant DNS-edit access for CI. Use an appropriate expiry and never the global API key.
4. An approved dedicated D1 owner, organizer-review/notification method, retention period, and newsletter provider. Configure/test the implemented forms according to `docs/forms-setup.md`. Production credentials are not needed for local tests.
5. Access to the **existing** Supabase project if one exists. Confirm identity before changing anything. Keep existing users/profiles; do not create a replacement project or run migrations blindly.
6. Production-capable SMTP or a Supabase Send Email hook for public magic links. Confirm sender-domain ownership and delivery to an address outside the project team.
7. The registrar/DNS owner and a complete inventory/export of current DNS, including mail and verification records. DNS changes are a separate, later approval.

Do not request a Supabase service-role key for this frontend. It needs only the project URL and public anon key. Use dashboard access for configuration; separately authorized management credentials must stay outside the repository and build output.

### GitHub configuration for an authorized preview

Under repository **Settings > Secrets and variables > Actions**, configure:

| Name | Kind | Purpose |
|---|---|---|
| `CLOUDFLARE_ACCOUNT_ID` | Secret | Exact target account |
| `CLOUDFLARE_API_TOKEN` | Secret | Scoped deployment token, not a global API key |
| `PUBLIC_SUPABASE_URL` | Secret, optional for an unconfigured preview | Embedded in the browser bundle during build |
| `PUBLIC_SUPABASE_ANON_KEY` | Secret, optional for an unconfigured preview | Public anon key, never the service-role key |
| `PUBLIC_FORMS_ENABLED` | Variable | Leave unset/false until runtime form setup is verified, then set `true` and rebuild |
| `CLOUDFLARE_PREVIEW_DEPLOY_ENABLED` | Variable | Leave unset/false until public preview deployment is authorized; set exactly `true` to enable |

The two `PUBLIC_SUPABASE_*` values are public by design despite using the GitHub secret store. Their security depends on Supabase RLS. Adding them only as Cloudflare runtime variables does not configure an already-built static bundle; rebuild after changes.

The workflow has `contents: read` permission and does not need repository write access. Enabling deployment allows future push, scheduled, and manual runs to update this preview; leave it disabled if continuing deployment is not intended.

## Gate 1: validate source and build

Only after code execution is authorized:

```sh
# Use Node 24 from .nvmrc. Node 20 does not satisfy the checked-in lockfile.
npm ci
npm run build
```

Required evidence:

- Successful build and expected static pages under `dist/`.
- A separate build with both `PUBLIC_SUPABASE_*` values absent succeeds; profile pages show the unconfigured notice rather than throwing.
- Desktop/mobile rendering and navigation checked, including JavaScript-disabled navigation outside the explicitly JavaScript-dependent profile feature.
- Changed content, external links, empty states, and removed sample content reviewed.

The build runs the Meetup fetcher and can update `src/data/events.json`; inspect rather than blindly commit that change. A build with feed warnings is not proof of fresh event data. Verify real events separately. Run `npm test` and record its actual result. External services are mocked; passing tests do not prove deployed D1, auth or email behavior.

## Gate 2: configure and verify the implemented forms

The `ask`, `job`, `volunteer`, and `newsletter` forms now POST to `/api/forms` without JavaScript. The handler validates and saves to a dedicated private D1 table before returning a receipt. Job publication remains manual; newsletter requests are not active mailing-list enrollments. A static `/thanks` visit is not a receipt.

Follow [docs/forms-setup.md](docs/forms-setup.md) for the exact configuration, limits, privacy boundaries, migration, organizer review, retention and optional metadata-only notification contract. The source includes no real binding, secrets or outbound destination. Both runtime intake (`FORMS_ENABLED`) and build-time UI (`PUBLIC_FORMS_ENABLED`) are disabled until setup is verified.

Before launch, obtain the owner's choices for database/account ownership, authorized organizers, review/notification method, retention and newsletter provider. Provision/apply the migration only to the confirmed dedicated forms database. Verify successful and failed submissions against actual rows, no-JavaScript use, deduplication, rate controls, cleanup and notification retries on an authorized preview. A local mock test is not proof of any of these external services.

Export any existing Netlify submissions before retiring that service. Keep exports private and protect CSV imports against user-controlled spreadsheet formulas. Do not publish submissions or add job/volunteer contact addresses to a mailing list.

## Gate 3: verify Supabase profiles and sign-in

Keep the existing project, users, `work_profiles` rows, and RLS policies. A hosting migration does not require a new database.

1. Confirm schema/policies match reviewed SQL in `supabase/`. For a genuinely new project, obtain explicit creation/schema authorization and review the migration first.
2. Retain production Site URL `https://shecodesokc.org`. Add the **actual returned preview origin** plus `/work/me` to Authentication > URL Configuration. Do not invent a preview URL or allowlist arbitrary origins. Use exact production redirects.
3. Configure custom SMTP or an email hook. Supabase's default sender is for evaluation: it sends only to project-team addresses and currently allows two emails/hour. It does not support ordinary public sign-in out of the box. Do not disable email confirmation as a workaround.
4. Supply the two public build values and rebuild.
5. Send a magic link to an authorized address outside the project team. Follow it and verify the correct hostname/session.
6. Verify create, edit, hide, show, sign-out, and delete with an explicitly disposable profile. Check that anonymous visitors cannot read hidden profiles and a second test account cannot modify the first account's row.

Sources: [SMTP requirements](https://supabase.com/docs/guides/auth/auth-smtp), [redirect configuration](https://supabase.com/docs/guides/auth/redirect-urls).

## Gate 4: publish and verify an authorized preview

After the owner approves public preview publication and the account/name are confirmed:

1. Review final source and workflow. Ensure `wrangler.jsonc` has no production custom domain/routes and the Worker name is unused or explicitly owned by this project.
2. Configure scoped CI secrets and enable `CLOUDFLARE_PREVIEW_DEPLOY_ENABLED`.
3. Run **Build and optional Cloudflare preview** in GitHub Actions, or use a separately authorized reviewed workflow.
4. Verify the exact commit, build, deployment step, and URL returned by Cloudflare. A successful build with a skipped deploy step is not a deployment.
5. Open the returned public preview and check every route, including `/work`, `/work/me`, `/work/me/`, `.html` variants, query strings, and an unknown route. Unknown routes should return an appropriate non-success response, not silently serve the homepage.
6. Complete form/profile checks above. If previewing earlier for appearance review, label it incomplete, do not accept real submissions, and do not describe unresolved features as working.

The daily trigger fetches Meetup data before building and deploys only while enabled. Verify an actual scheduled run and its updated data before relying on it. Clean CI checkouts do not retain earlier uncommitted feed results, so a growing historical archive still needs a separately agreed persistence strategy.

## Gate 5: production cutover is a separate decision

**Stop until Gates 1-4 pass and the owner approves DNS/custom-domain changes.** This preparation intentionally contains no production-domain deployment configuration.

- Inventory the current live host, registrar, nameservers, DNSSEC, certificates, redirects, and DNS records. Save a rollback plan and keep the old host operational.
- Verify domain ownership, the `www` canonical redirect, and the intended Cloudflare account. Workers custom domains require an active Cloudflare zone. Moving nameservers is not merely changing an A record.
- Preserve MX, SPF, DKIM, DMARC, subdomains, and service-verification records. Coordinate DNSSEC correctly if nameservers change.
- Deliberately decide how the validated preview becomes production and update reviewed deployment config. Do not attach production DNS to an incomplete preview.
- Add only approved domains/routes; check propagation, HTTPS, and all critical flows on the real domain, including the exact Supabase redirect.
- Keep rollback until production notifications, auth delivery, and daily event refresh have been observed successfully.

See [Workers custom domains](https://developers.cloudflare.com/workers/configuration/routing/custom-domains/). If choosing Pages instead, [apex domains require Cloudflare nameservers](https://developers.cloudflare.com/pages/configuration/custom-domains/); that is a different reviewed deployment path.

## Cost and maintenance checks

Recheck current plans with the owner before purchase or activation:

- [Workers static assets](https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/): static requests are free/unlimited, with no additional asset-storage charge. Dynamic handlers have separate [Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/); Paid starts at $5/month.
- [Supabase Free](https://supabase.com/pricing) can pause after a week of inactivity. Do not promise continuously available profiles on that tier. Pro starts at $25/month.
- [Formspree](https://formspree.io/plans), if chosen: Free has limited submissions/history and lacks paid export/custom-thank-you features. Do not assume an equivalent newsletter-export workflow is free.
- [Cloudflare Email Service](https://developers.cloudflare.com/email-service/platform/pricing/), if chosen: verified-destination notifications can be free; arbitrary-recipient transactional sending requires Workers Paid. Sending is Beta. Verify setup and delivery before using it for sign-in mail.

Assign owners for DNS, billing, credentials, Supabase/email health, form notifications, and scheduled build failures. Remove obsolete Netlify credentials only after cutover and the rollback window.

## Handoff

Report the exact commit, account/project identities, returned preview/live URLs, actual checks, and remaining blockers. Never include API tokens, service-role keys, SMTP passwords, or database passwords in the handoff document.

Launch status: **local implementation/tests are not deployment evidence; real D1 and notification setup remain unconfigured, forms are disabled, and Supabase/SMTP and DNS still need verification.**
