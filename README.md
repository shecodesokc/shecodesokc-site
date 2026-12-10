# shecodesokc.org

The SheCodesOKC website. Static site built with [Astro](https://astro.build) and Cloudflare Pages Functions. Forms and member accounts are stored in D1. No CMS or WordPress.

**Launch status:** the code is ready, but the live Pages project still needs the D1 database, secrets, and a deploy. Those steps are in [DEPLOY.md](DEPLOY.md). This repository cannot do them by itself. The domain already points at Pages project `shecodesokc-review`.

## What's on the site

| Page | What it is | Where the content comes from |
|---|---|---|
| `/` | Hero with the next meetup, ways to connect, member of the month, other Techlahoma events | `src/config/site.ts` + the pieces below |
| `/events` | Our upcoming and past events, plus upcoming events from every Techlahoma group | Techlahoma Pro network, pulled at build time |
| `/speakers` | Past talks with video/slide links, and a "give a talk" call to action | `src/content/speakers/*.md` |
| `/members` | SheCodesOKC members who were named Techlahoma Member of the Month | `src/content/members/*.md` |
| `/work` | Public list of members looking for work | D1 table `work_profiles` via `/api/profiles` |
| `/work/me` | Create an account or sign in with email and password, then add, edit, hide, or delete your own profile | D1 `users` and `sessions` |
| `/ask` | Questions, talk pitches, sponsor inquiries. One form. | Private D1 form storage |
| `/jobs` | Open roles, plus a form for companies to post one | `src/content/jobs/*.md`; D1 submissions require organizer review |
| `/sponsor` | Sponsor tiers and what each gets | Edit the `tiers` list at the top of `src/pages/sponsor.astro` |
| `/volunteer` | Volunteer roles and a sign-up form | Edit `roles` in `src/pages/volunteer.astro`; private D1 submissions once configured |
| `/share` | Share a project for organizer review. It stays pending and private until approved | D1 table `project_submissions` via `/api/projects` |
| Footer | Newsletter request | Explicit consent stored for review; mailing-list enrollment is separate |

The forms are `ask`, `job`, `volunteer`, `newsletter`, and the project form on `/share`. The first four POST to `/api/forms` without JavaScript. The project form POSTs to `/api/projects`. Each request is validated and stored before it is acknowledged, with a honeypot, bounded quotas, and optional Turnstile. A saved receipt confirms storage, not email delivery, newsletter enrollment, or publication. Project rows store a name, a reply email, a title, one https project link, a description of at most 280 characters, an optional screenshot link, an optional social handle, and consent. The reply email is shown only on the organizer page. Screenshot files are not uploaded. Accounts are email and password, not magic links. Organizers review submissions at `/admin` only when their email is listed in `ADMIN_EMAILS` and an operator has set `users.is_admin` to `1`. Signup does not grant that flag. Approving a project does not post it on the site or on social media. See [DEPLOY.md](DEPLOY.md).

`docs/organizer-runbook.md` is a month-by-month checklist for whoever runs the group next.

## Deploying

Read [DEPLOY.md](DEPLOY.md) before installing, running code, publishing, or changing infrastructure. Source preparation does not authorize these actions. Use the existing repository and service accounts when available; do not replace them or create new accounts blindly.

### Cloudflare Pages

`wrangler.jsonc` targets the existing Pages project `shecodesokc-review`. GitHub Actions deploys it (`.github/workflows/deploy.yml`):

- Every pull request from a branch in this repository runs the tests and the build, deploys a preview to `<branch>.shecodesokc-review.pages.dev`, and comments the link on the pull request. Previews have forms off and no database binding.
- Every merge to `main` deploys to production, https://shecodesokc.com.
- Pull requests from forks run the checks in `check.yml` only. They get no secrets and no preview.

The workflow needs the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`. Runtime secrets and the D1 binding stay on the Pages project. Database migrations and secrets are still applied by hand; see [DEPLOY.md](DEPLOY.md).

### How to make a change

Branch, open a pull request, check the preview link the bot comments, get one approving review, merge. Merging deploys. Details are in [CONTRIBUTING.md](CONTRIBUTING.md).

### Production cutover

Build and browser checks, all four form deliveries, profile create/edit/hide/delete, and sign-in must be verified on the Pages project before calling the launch done. DNS already points at `shecodesokc-review`. Do not change nameservers or mail records as part of this work. The remaining setup is the D1 database, secrets, and deploy in [DEPLOY.md](DEPLOY.md).

## Editing content

Everything below is a text file. Edit on GitHub.com directly if you don't want to clone.

**Links, organizers, sponsors, and our Meetup group:** `src/config/site.ts`. The Events page shows every Techlahoma group. Those groups are discovered from the [Techlahoma Pro network](https://www.meetup.com/pro/techlahoma), not from a fixed list in the config.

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

`scripts/fetch-events.mjs` loads events for every group in the Techlahoma Pro network. It reads the public network page and each member group's events page (the `__NEXT_DATA__` those pages include), and it asks Meetup's public `gql2` endpoint for the member list when that endpoint answers. No API key is required. A group's iCal feed is only a fallback. Dated conferences on techlahoma.org are read from the WordPress pages for `/conferences/` and the home page. The site does not publish an events iCal or calendar API, so a conference is added only when that page includes a real date, under the group name Techlahoma. The same listing as a Meetup event (the same Meetup link, or the same title and a start within a few hours) is stored once. Events are merged into `src/data/events.json` by event id, keeping about 18 months of history. Locations include the city, such as OKC, Tulsa, or Online. If Meetup cannot be reached or nothing comes back, the saved file is left as it is and the build continues. If the website request fails, Meetup events are still saved.

The original sample events stay in `docs/examples/events.sample.json`, outside the production data. A daily GitHub Actions schedule rebuilds and deploys production so new events show up without a pull request. That job does not commit `events.json`. A laptop build without a network uses the last saved file.
