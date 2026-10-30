# Help maintain the SheCodesOKC website

You do not need to know Astro to update a speaker, recognition, job or link. You can ask your own coding agent to prepare the change, then review it before it goes live. Content stays in this repository, not in a CMS.

## Choose your starting point

- **Use your own agent:** clone the existing repository, open its folder in your coding agent, and give it the request below.
- **Use our prepared maintainer instructions:** ask your agent to read [`docs/agents/maintainer-prompt.md`](docs/agents/maintainer-prompt.md), then describe your change. This is a ready-made role for your agent, not a separate hosted service or shared login.
- **Use GitHub without an agent:** open the relevant content file, choose Edit, and propose the change on a new branch with a pull request. A pull request is a proposed change that an organizer can review before publishing.

Use your own GitHub and agent accounts. Ask the organizer for the existing repository link and appropriate access if you cannot open it. Do not create a replacement repository or make this repository public. Forks can be used only if the repository's visibility and organization policy permit them; otherwise ask an organizer about a contribution branch or send them the proposed text privately.

For an agent, a useful first message is:

> Read AGENTS.md, CONTRIBUTING.md and docs/agents/maintainer-prompt.md. I want to [describe the change]. Here are the verified details and source links: [details]. Prepare the smallest change on a new branch and show me the result. Do not push, publish, deploy, change permissions or access private submissions. Tell me what you checked and what still needs my review.

Replace the bracketed text. Do not paste passwords, API keys, private submissions or email sign-in links.

## Where changes belong

| Change | File or folder |
| --- | --- |
| Speaker or talk details | `src/content/speakers/` |
| Member recognition or spotlight | `src/content/members/` |
| Reviewed job listing | `src/content/jobs/` |
| Organizers, sponsors, links, Meetup groups | `src/config/site.ts` |
| Verified recordings and thumbnail sources | `src/data/playlist-recordings.json`, `public/images/talks/`, `docs/talk-thumbnail-sources.md` |
| Appearance | `src/styles/global.css` and the affected Astro component/page |

The examples in [README.md](README.md) and schemas in `src/content.config.ts` define the content fields. The agent can use [`shecodes-content`](.agents/skills/shecodes-content/SKILL.md) for the editing procedure and [`shecodes-qa`](.agents/skills/shecodes-qa/SKILL.md) to check the result.

## Check a change on your computer

Only install or run project code when you have reviewed and trust the checkout and have authorized execution. Use Node 24 from `.nvmrc`. From the repository folder:

```sh
npm ci
node scripts/check.mjs
npm run dev
```

Open the local address printed by the dev server. Check the changed page on a narrow and wide screen, follow its links and use the keyboard. Stop the server with Ctrl+C when finished.

For content-only browser review, use an unconfigured checkout: no live Supabase values in local `.env` files or your shell, and `PUBLIC_FORMS_ENABLED` unset or false. The checker's temporary overrides do **not** carry over to the separate `npm run dev` process. If an existing checkout has live settings, ask the maintainer for a clean review checkout rather than deleting credentials or testing real submissions/sign-in accidentally.

`scripts/check.mjs` runs the tests and the locked Astro static builder, with forms and Supabase profiles unconfigured. It does not run the Meetup fetcher, install packages, deploy, or require service credentials. It checks that the saved event snapshot was not changed. A date-sensitive page can still change as time passes; this is a build from saved content, not a guarantee of byte-for-byte reproducibility.

The helper is not a network sandbox or a scrubber for unrelated environment secrets. Run trusted code in your agent's restricted workspace or an unprivileged clean environment; do not give content checks production credentials.

For an intentional event refresh, use the separate existing `npm run fetch-events` / `npm run build` procedure and review the resulting `src/data/events.json` diff. A successful fallback build does not prove fresh Meetup data. The PR check does not replace production service verification in [DEPLOY.md](DEPLOY.md).

## Send it for review

1. Keep one request per branch. Review the diff and remove unrelated/generated changes.
2. When you explicitly want to send it, ask the agent to push that branch and open a **draft pull request**, or do so yourself. Pushing sends the files to GitHub; opening a PR makes them visible to people with repository access.
3. Include your sources, affected pages, screenshots if appearance changed, and the checks actually run. The PR template helps with this.
4. Ask an authorized organizer to review. Wait for the **PR source checks** job. Green checks are not permission to merge or publish.
5. An authorized maintainer decides whether to merge. Merging to `main` can trigger the existing deployment workflow if its deployment switch has been enabled. Do not merge as a way to request a preview.

Never commit `.env`, credentials, `node_modules`, `.astro` or `dist`. Photos and public profile information need permission to publish. Job submissions are private until an organizer approves the public listing; newsletter consent is not permission to publish an address.

## Things contributors do not need

Normal content changes need **no Cloudflare login, DNS access, private D1 data, Supabase administrator account or service-role key**. The agent instructions are guidance, not access control. Keep your agent's sandbox and approval prompts enabled.

Changes to deployment, dependencies, agent instructions, forms, auth, database policies or permissions need a deliberate maintainer review. See [review and access boundaries](docs/agents/review-and-access.md). A successful local build does not mean forms, profile sign-in, notifications or production hosting are configured.

## If your agent does not find the instructions

Ask it to open the exact skill file path rather than assuming it loaded a skill automatically. See [agent compatibility](docs/agents/compatibility.md). If it cannot run a check or lacks access, it should name the blocked step, not claim success or ask for broad administrator credentials.
