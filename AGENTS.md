# Instructions for coding agents

This is the SheCodesOKC website: an Astro static site with Cloudflare Pages Functions and D1 for forms and member accounts. Read this whole file before doing anything. Deploy steps live in `DEPLOY.md`. Do not deploy, create the database, or set secrets unless that task explicitly authorizes it.

## If you were asked to deploy

Follow `DEPLOY.md` top to bottom. Source preparation is not deployment authorization. Do not create accounts, publish a preview, configure credentials, migrate data, or change DNS without the appropriate authorization. Do not cut over production until all launch blockers have been verified.

## Stack and commands

- Use Node 24 (see `.nvmrc`). The locked Astro package requires at least Node 22.23.4. `npm ci` to install.
- `npm run dev` for a local server, `npm run build` to build (it fetches Meetup events first, then runs `astro build`). Output goes to `dist/`.
- `npm run fetch-events` refreshes `src/data/events.json` on its own.
- The build must succeed with no Cloudflare secrets and no Supabase keys. Account pages show a clear notice when the API is unavailable.

## Where things live

- `src/config/site.ts`: links, organizers, sponsors, Meetup group slugs. Most "change a link" tasks end here.
- `src/content/{speakers,members,jobs}/*.md`: content. Schemas in `src/content.config.ts`.
- `src/pages/*.astro`: one file per page. `src/layouts/Base.astro` is the shell with nav and footer.
- `src/styles/global.css`: all styling. Color tokens at the top.
- `src/lib/events.ts`: event helpers. `scripts/fetch-events.mjs`: Techlahoma Pro network events, dated conferences from techlahoma.org, and iCal as a fallback.
- `src/pages/work/*.astro`: looking-for-work profiles. The browser calls `/api/profiles` and `/api/auth/*`. `src/lib/supabase.ts` still holds the HTML escaping helpers. `supabase/` is unused reference SQL.
- `worker/forms.mjs`, `worker/projects.mjs`, `worker/accounts.mjs`, `worker/app.mjs`, and `functions/`: form posts, private project submissions, password accounts, sessions, profiles, and the organizer page at `/admin`. `worker/migrations/` is the D1 schema. Setup is in `DEPLOY.md` and `docs/forms-setup.md`.
- `wrangler.jsonc`: Pages project `shecodesokc-review`, D1 database `shecodesokc-forms`. Secrets are not in the file. Admin is `users.is_admin` plus the `ADMIN_EMAILS` allowlist. Signup does not grant admin.
- `.github/workflows/deploy.yml`: preview deploy on pull requests; production deploy on push to main, a daily 11:00 UTC schedule, and a manual run. The build refreshes events into the deploy and does not commit `src/data/events.json`.

## Rules

- Do not add a CMS, a framework, React, Tailwind, or a backend server. Forms, password accounts, and the organizer-only `/admin` page are the Pages Functions in `functions/`. Do not add a public read API for submissions.
- Do not commit `.env`, `node_modules`, `dist`, or any key. The Supabase anon key is public by design; the service role key must never appear in the repo.
- Keep every page working with JavaScript disabled except `/work` and `/work/me`.
- No em dashes in user-facing copy. Sentence case for headings.
- Before release: `npm run build` must pass, and the rendered site must be checked. If the active task prohibits running code, do not install or execute project code; report those checks as not run and leave release blocked.
- When you need a secret or a login the human has not given you, stop and ask for exactly that one thing. Do not guess, and do not create accounts on their behalf.
