# Form implementation verification

Checked locally on October 30, 2026. This is source/local evidence, not deployed-service approval.

## Passed

- `tests/forms.test.mjs`: 22 tests using Node's test runner and a real in-memory SQLite database behind a D1-shaped adapter. Outbound network is forbidden except explicitly injected test responses.
- Aggregate `npm test`: 80 tests passed at the tested snapshot, including other agents' profile, presentation/contrast, and video-link tests.
- An isolated build with `PUBLIC_FORMS_ENABLED=true`, both Supabase values empty, and Astro telemetry disabled generated 11 static pages successfully. Empty jobs warnings reflect the intentionally unpublished sample content.
- Parsed built HTML: all four forms use native HTML POST to `/api/forms`, correct hidden form names, and enabled submit buttons in the enabled build. Newsletter consent is explicitly required. No Netlify attributes remain. `/thanks` does not falsely claim receipt.

The initial isolated build stopped before compilation because Astro telemetry tried to create a config directory outside the writable workspace. Retrying with the supported `ASTRO_TELEMETRY_DISABLED=1` setting passed; no permission escalation or home-directory write was used.

## Test coverage

- All four valid payloads and honest saved receipts, with no reflected personal data.
- Missing/disabled configuration, storage errors, origin restrictions, content types, missing trusted IP, streaming body limits, and server-side validation.
- Unknown/repeated fields, control characters, HTTPS-only job links, enum choices, explicit newsletter consent and honeypot rejection.
- Parameterized persistence of SQL-like input without executing it.
- Atomic count limits, rolling deduplication, simultaneous identical requests, daily/rolling quota behavior and midnight boundaries.
- A maximum-length 4,000-character CJK message fitting the URL-encoded body cap.
- Metadata-only authenticated notifications with stable idempotency keys, refusal to follow redirects, retry/backoff, concurrent leases, exhausted retries and interrupted-sender lease recovery.
- Retention cleanup and ordinary static-asset fallback.

An independent source review identified three boundary cases during development: fixed-bucket retry duplication, midnight resetting the short-window quota, and the original body cap rejecting valid long Unicode text. All three were fixed and now have regression tests.

The reviewer independently rechecked the corrected source and reran all 22 form tests successfully. The review found no remaining concrete source blocker within its scope; this is not a full security audit or deployed-service verification.

## Not established here

- Real Cloudflare runtime/D1 binding, actual migration, deployed HTTP behavior or account access controls.
- Live organizer notification, SMTP, delivery-provider deduplication or inbox receipt.
- Real maintenance schedule, backups/export retention or production abuse resistance.
- A live newsletter confirmation/unsubscribe workflow.
- End-to-end browser submission against a configured Worker with JavaScript disabled.

Both checked-in form switches remain off. The isolated enabled build is a local QA artifact, not a published or activated service. Use `docs/forms-setup.md` and `DEPLOY.md` for the remaining setup and authorization gates.
