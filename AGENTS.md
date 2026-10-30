# Instructions for coding agents

This is the SheCodesOKC website: an Astro static site with Supabase for member profiles and a small Cloudflare Worker for private D1-backed form submissions. Source is prepared, but real form services are unconfigured and disabled by default. Read this whole file before doing anything.

## If you were asked to deploy

Follow `DEPLOY.md` top to bottom. Source preparation is not deployment authorization. Do not create accounts, publish a preview, configure credentials, migrate data, or change DNS without the appropriate authorization. Do not cut over production until all launch blockers have been verified.

## Stack and commands

- Use Node 24 (see `.nvmrc`). The locked Astro package requires at least Node 22.23.4. `npm ci` to install.
- `npm run dev` for a local server, `npm run build` to build (it fetches Meetup events first, then runs `astro build`). Output goes to `dist/`.
- `npm run fetch-events` refreshes `src/data/events.json` on its own.
- The build must succeed with no Supabase keys set. Pages degrade to a "not switched on yet" notice.

## Where things live

- `src/config/site.ts`: links, organizers, sponsors, Meetup group slugs. Most "change a link" tasks end here.
- `src/content/{speakers,members,jobs}/*.md`: content. Schemas in `src/content.config.ts`.
- `src/pages/*.astro`: one file per page. `src/layouts/Base.astro` is the shell with nav and footer.
- `src/styles/global.css`: all styling. Color tokens at the top.
- `src/lib/events.ts`: event helpers. `scripts/fetch-events.mjs`: the Meetup iCal fetcher.
- `src/lib/supabase.ts` and `src/pages/work/*.astro`: the profiles feature. `supabase/schema.sql` and `supabase/migrations/` hold the same SQL.
- `worker/forms.mjs` and `worker/migrations/`: form POST handling, private D1 schema, notification outbox and cleanup. Setup/limits are in `docs/forms-setup.md`.
- `wrangler.jsonc`: preview target with static assets and form Worker, but no real D1 binding, credentials or production domains.
- `.github/workflows/deploy.yml`: builds on push and daily; deployment is disabled unless the explicit preview-deploy repository variable is enabled.

## Rules

- Do not add a CMS, a framework, React, Tailwind, or a backend server. The approved small framework-free form Worker is the only form API; do not expand it into an admin/public-data service without authorization.
- Do not commit `.env`, `node_modules`, `dist`, or any key. The Supabase anon key is public by design; the service role key must never appear in the repo.
- Keep every page working with JavaScript disabled except `/work` and `/work/me`.
- No em dashes in user-facing copy. Sentence case for headings.
- Before release: `npm run build` must pass, and the rendered site must be checked. If the active task prohibits running code, do not install or execute project code; report those checks as not run and leave release blocked.
- When you need a secret or a login the human has not given you, stop and ask for exactly that one thing. Do not guess, and do not create accounts on their behalf.
