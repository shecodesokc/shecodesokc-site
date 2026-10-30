# shecodesokc.org

The SheCodesOKC website. Static site built with [Astro](https://astro.build), prepared for Cloudflare Workers Static Assets, with Supabase for the "looking for work" profiles. No CMS or WordPress.

**Migration status:** source implementation, not a verified deployment. The four native HTML forms now have a D1-backed Cloudflare Worker, but real database/notification setup is not configured and forms stay disabled by default. Profiles need verified Supabase and production email configuration. Do not change production DNS yet. See [DEPLOY.md](DEPLOY.md) and [form setup](docs/forms-setup.md) for launch gates.

## What's on the site

| Page | What it is | Where the content comes from |
|---|---|---|
| `/` | Hero with the next meetup, ways to connect, member of the month, other Techlahoma events | `src/config/site.ts` + the pieces below |
| `/events` | Our upcoming and past events, plus upcoming events from other Techlahoma groups | Meetup iCal feeds, pulled at build time |
| `/speakers` | Past talks with video/slide links, and a "give a talk" call to action | `src/content/speakers/*.md` |
| `/members` | SheCodesOKC members who were named Techlahoma Member of the Month | `src/content/members/*.md` |
| `/work` | Public list of members looking for work | Supabase table `work_profiles` |
| `/work/me` | Sign in with an email link, then add, edit, hide, or delete your own profile | Supabase auth + table |
| `/ask` | Questions, talk pitches, sponsor inquiries. One form. | Private D1 form storage once configured; disabled by default |
| `/jobs` | Open roles, plus a form for companies to post one | `src/content/jobs/*.md`; D1 submissions require organizer review |
| `/sponsor` | Sponsor tiers and what each gets | Edit the `tiers` list at the top of `src/pages/sponsor.astro` |
| `/volunteer` | Volunteer roles and a sign-up form | Edit `roles` in `src/pages/volunteer.astro`; private D1 submissions once configured |
| Footer | Newsletter request | Explicit consent stored for review; mailing-list enrollment is separate |

The four forms are `ask`, `job`, `volunteer`, and `newsletter`. They POST to `/api/forms` without JavaScript. The Worker validates and stores requests before acknowledging them, with bounded quotas and optional metadata-only webhook notifications. Choose the database owner, review method, retention, and newsletter provider before configuration. Both runtime and public build-time switches are off until setup is verified. A saved receipt confirms storage, not email delivery or newsletter enrollment. See [form setup and limitations](docs/forms-setup.md). Export existing Netlify submissions before retiring that service.

`docs/organizer-runbook.md` is a month-by-month checklist for whoever runs the group next.

## Deploying

Read [DEPLOY.md](DEPLOY.md) before installing, running code, publishing, or changing infrastructure. Source preparation does not authorize these actions. Use the existing repository and service accounts when available; do not replace them or create new accounts blindly.

### Cloudflare static preview

`wrangler.jsonc` serves static `dist/` assets plus `worker/forms.mjs`, using the provisional `shecodesokc-preview` name. It includes no real D1 database ID, credentials, notification endpoint or production routes. Cloudflare's static Astro deployment needs no Astro adapter. Verify the name is unused or belongs to this project before authorized publication. A `workers.dev` preview is public, not private.

The workflow tests and builds on pushes to `main`, daily at 11:17 UTC, and manually. It reads Node 24 from `.nvmrc`. Cloudflare deployment is disabled by default. After publication is authorized and prerequisites are reviewed, configure scoped `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` GitHub Actions secrets, then set `CLOUDFLARE_PREVIEW_DEPLOY_ENABLED` to exactly `true`. This enables subsequent push, daily and manual deployment. Form activation has separate settings in [form setup](docs/forms-setup.md). No workflow step provisions D1, applies migrations or changes DNS.

### Supabase profiles

Keep the existing Supabase project and data. The static frontend needs `PUBLIC_SUPABASE_URL` and `PUBLIC_SUPABASE_ANON_KEY` during the build, supplied through GitHub Actions secrets or a local ignored `.env`. No service-role key belongs in this site. Missing values intentionally show an unconfigured notice. Runtime-only Cloudflare variables cannot update an already-built bundle.

Review and verify the `work_profiles` schema and row-level security in `supabase/`. Add the actual preview origin's `/work/me` URL to the auth redirect allowlist; retain exact `https://shecodesokc.org/work/me` for production. Owners must be able to manage only their own profile, and hidden profiles must not be publicly readable.

Public magic-link sign-in requires custom SMTP or an email hook. Supabase's built-in sender only sends to project-team addresses and currently permits two emails/hour; it is not a production mail service. Verify delivery to an authorized non-team address and the full login/profile flow before launch. Do not disable confirmation to bypass delivery restrictions. [Supabase SMTP requirements](https://supabase.com/docs/guides/auth/auth-smtp).

### Production cutover

Build and browser checks, all four form deliveries/export, profile permissions, real magic-link delivery, and a scheduled refresh must be verified before production cutover. Keep the old host for rollback. Changing the Cloudflare zone/nameservers or custom domains requires explicit authorization and preservation of all existing DNS, including mail records. The checked-in configuration deliberately does not attach `shecodesokc.org`.

## Editing content

Everything below is a text file. Edit on GitHub.com directly if you don't want to clone.

**Links, organizers, sponsors, which Meetup groups show up:** `src/config/site.ts`. To add a Techlahoma group to the Events page, add its Meetup slug (the part after `meetup.com/`) to the `groups` list. All of them are listed at [meetup.com/pro/techlahoma](https://www.meetup.com/pro/techlahoma).

**A new speaker:** add `src/content/speakers/2026-11-firstname-lastname.md`:

```md
---
name: Jane Doe
talk: Shipping a side project in a weekend
date: 2026-11-19
video: https://www.youtube.com/watch?v=...
slides: https://...
photo: /photos/jane.jpg
links:
  linkedin: https://www.linkedin.com/in/...
---
One or two sentences about the talk.
```

`video`, `slides`, `photo`, and `links` are all optional. Photos go in `public/photos/`.

Individual YouTube video links automatically get a recording thumbnail. Playlist-only links do not: keep them as a playlist until the exact recording is known. To serve a verified thumbnail locally, save it under `public/images/talks/` and add `thumbnail: /images/talks/VIDEO_ID.jpg` to that speaker's front matter. Keep the original `video` link for attribution and playback. Current thumbnail sources and verification are in `docs/talk-thumbnail-sources.md`.

The Speakers archive includes all 83 public entries from the supplied YouTube playlist. This reviewed snapshot lives in `src/data/playlist-recordings.json`, with original playlist positions, exact titles, source links, channel attribution, and verified YouTube publication timestamps. Static archive pages sort newest publication first and show 12 recordings per page, with ordinary Previous/Next and numbered links that work without JavaScript. Dates are explicitly publication dates, not inferred meetup dates. Existing speaker cards with the same video ID are not repeated; distinct videos with similar titles remain. Update the snapshot and matching local images together after checking the complete public playlist and each watch page; no API key or build-time YouTube fetch is needed. Run `npm test` and `npm run build` after updating it.

**A member of the month:** add `src/content/members/2026-11-firstname-lastname.md`:

```md
---
name: Jane Doe
month: 2026-11-01
role: Techlahoma Member of the Month
photo: /photos/jane.jpg
---
Why they were nominated.
```

The newest one shows on the homepage automatically. To feature a member without the award, add `type: spotlight` to the front matter; they'll appear in the spotlights section instead.

**A job listing:** after the replacement form has been configured and verified, review the submitted role from your chosen notification service. If it looks legitimate, add `src/content/jobs/2026-11-company-role.md`:

```md
---
title: Junior Front-End Developer
company: Example Co
location: Oklahoma City (hybrid)
url: https://example.com/careers/123
posted: 2026-11-01
expires: 2026-12-15
---
Two or three sentences from their submission.
```

Listings disappear on their own after `expires`. An unpublished example lives in `docs/examples/jobs/2026-11-example-role.md`; copy it into `src/content/jobs/` only after replacing all sample details with a verified role.

**Colors and fonts:** the top of `src/styles/global.css`. Six color variables control the whole site.

## Local development

Use Node 24 (the version in `.nvmrc`). The locked Astro dependency requires at least Node 22.23.4; Node 20 is not supported by this lockfile.

```
npm install
cp .env.example .env   # optional, only needed to test profiles locally
npm run dev
```

`npm run build` fetches events then builds. If Meetup can't be reached (for instance on a laptop without network), the last saved `src/data/events.json` is used, so the build never fails because of Meetup.

## How events work

`scripts/fetch-events.mjs` downloads each group's public iCal feed (`meetup.com/<slug>/events/ical/`), which needs no API key or Meetup Pro access. It merges new events into `src/data/events.json`, keeping about 18 months of history from the data present in that build. The original sample events are preserved outside the production data source in `docs/examples/events.sample.json`. Production starts with an empty event list rather than publishing unverified dates. A successful fetch supplies real events; if no feed can be reached and no verified events have been saved, the site shows its empty states. The current workflow does not commit refreshed event data, so growing history between clean CI builds still needs a persistence strategy.

If you ever want richer data (RSVP counts, photos), Techlahoma's Meetup Pro network does include API access; that would be a small change to the fetch script.
