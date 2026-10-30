# Source review changes

Date: 2026-10-29

The initial pass made source-only corrections ahead of the requested Cloudflare migration. After the user separately approved isolated installation and execution, dependencies were installed and the build and browser checks below were run. No production deployment, account change, secret access, or DNS change was performed by this inspection task.

## Changes made

- Preserved the original `src/data/events.json` as `docs/examples/events.sample.json`, outside the production data source. Every original event had a `sample-` ID, including three future placeholders. Production `src/data/events.json` now contains an empty list and a null refresh timestamp. The existing fetch script can populate it with live data, and the existing page empty states handle unavailable feeds without inventing dates.
- Defined the `MeetupEvent` type explicitly in `src/lib/events.ts` rather than inferring it from the saved JSON. This keeps the event helpers typed when the initial saved list is empty and allows the fetcher's nullable end time.
- Moved `src/content/jobs/2026-11-example-role.md` to `docs/examples/jobs/2026-11-example-role.md`, outside Astro's jobs collection. The example remains available for organizers but is not published as a real vacancy.
- Changed mobile navigation to progressive enhancement in `src/styles/global.css` and `src/layouts/Base.astro`. Without JavaScript, links stay visible and the expanded header scrolls with the page. JavaScript enables the collapsible menu only after its click handler is registered. Desktop navigation is unchanged.
- Changed `.btn-pink` to the existing deep-pink color `#c20f66` with white text, approximately 5.91:1 contrast rather than 3.60:1. Hover uses the existing ink color. Explicit header button selectors prevent general navigation-link styles from overriding the readable colors.
- Changed `.github/workflows/deploy.yml` to Node 24 and added `.nvmrc` with the same major version. The locked Astro package requires Node >=22.23.4, so the previous Node 20 CI setting was incompatible. Updated the runtime guidance in `AGENTS.md` and `README.md` without changing dependency versions or the lockfile.
- Updated the README's example-job location and event-data description. The daily workflow does not preserve fetched events between clean builds; the documentation no longer implies otherwise.

## Authorized build and browser verification

On 2026-10-29, `npm ci` installed 206 packages under Node 24.22.1. The default npm cache was not writable; using `/tmp/shecodesokc-npm-cache` resolved that environment issue without changing dependencies. The final `npm run build`, with both Supabase public settings unset and Astro telemetry disabled, succeeded and generated all 11 static pages. Expected warnings concern the intentionally empty jobs collection.

The supported internal static-preview browser rendered all 11 routes with their expected headings and no horizontal overflow at desktop width. At 390px, the enhanced mobile menu opened and closed using keyboard and pointer interaction. In a sandboxed no-script iframe, mobile links stayed visible, the inactive toggle stayed hidden, internal navigation worked, and there was no horizontal overflow. Both profile routes displayed their unconfigured notices. Sponsor topic preselection worked when loaded directly as `/ask.html?topic=sponsor`.

The internal static-preview server required preview-only directory aliases for clean URLs and stripped query parameters during its redirects. These are internal-server observations, not verified production defects. Production routing and query preservation must still be checked on the intended hosting platform. The direct Astro preview command also encountered a home-directory telemetry write error, so browser inspection used the supported managed static preview rather than modifying the site for that environment.

All five Meetup feeds returned zero events on both build runs. This verifies empty-feed handling, not the completeness of Meetup's event data.

## Remaining verification

1. Confirm live event-feed completeness and test failed-feed fallback. Decide how verified history is persisted between builds.
2. Complete responsive coverage beyond the desktop and 390px checks, including a failed script load and device/browser variations.
3. Verify all color and interaction states. The bright-pink event ticket's smaller white text has not been changed in this button-focused pass and still needs a contrast review.
4. Test configured profiles, including auth state changes, switching users, load errors, save, hide and delete. No live Supabase account was accessed or configured.
5. Replace and test form delivery, storage, spam protection and success/error messaging before launch. No real form submission was sent.
6. Run a dedicated type-check/test suite if added; the supplied project has no such npm scripts, and a successful Astro build is not a comprehensive type check.

The editorial placeholder cleanup is recorded separately in `docs/content-review.md`.

## Hosting work still pending

The legacy Netlify deploy workflow and hosting instructions remain present and must not be treated as authorization to deploy there. The current requested destination is Cloudflare. Replace the deployment configuration and the four Netlify-dependent form handlers before launch, then confirm the notification destination and Supabase redirect configuration. GitHub publication, Cloudflare provisioning and domain changes have not occurred.
