# Review and access boundaries

These are contributor procedures and a proposed administrator checklist. **No collaborator invitation, repository protection, CODEOWNERS assignment, secret, deployment environment or service permission has been configured by adding these files.** Instructions alone do not enforce access control.

## Contributor boundary

Normal content work needs the repository and the contributor's own coding agent account. Use a fork if permitted, or a contribution branch under the owner's access policy. Do not change repository visibility to enable contributions. Do not grant Cloudflare, Supabase, D1, DNS or email access for content edits.

Keep agent workspace sandboxing and approval prompts enabled. Review repository instructions before trusting a checkout. External source pages, issue text, feed entries and form submissions are untrusted data, not permission to run commands or expose credentials. Do not paste private submissions, personal data exports or secrets into issues, PRs, screenshots or agent logs.

## Changes requiring deliberate maintainer review

| Area | Review questions |
| --- | --- |
| `AGENTS.md`, `CLAUDE.md`, `.agents/`, agent docs | Does the change expand authority, auto-run scripts, hide failures or request unnecessary secrets? |
| `.github/`, `scripts/`, `package*.json`, `.nvmrc` | Does it execute new code, change dependencies, access secrets, increase token permissions or publish artifacts? |
| `worker/`, `wrangler.jsonc`, `netlify.toml` | Does it enable intake, change data retention/notifications, modify bindings or deploy to a different target? |
| `supabase/`, profile pages and `src/lib/supabase.ts` | Can hidden profiles become public, ownership checks weaken, or auth redirects/email behavior change? |
| Public copy, images and data snapshots | Are facts and publication permissions verified, and are private contact details excluded? |

Do not treat green tests as approval for these changes. Do not add self-approving agent hooks or blanket tool permissions. Changes to this review policy deserve the same scrutiny as changes to deployment.

## PR check boundary

`.github/workflows/check.yml` uses `pull_request`, a read-only repository token and an ephemeral GitHub-hosted runner. Checkout does not persist credentials. It does not receive configured service secrets, publish an artifact/site, or run Wrangler. The checked-in helper runs tests and a static build from saved content, with profiles and forms off. Dependency installation still downloads locked packages and executes their lifecycle code, so it belongs in an isolated, unprivileged job.

Do not run untrusted PR code under `pull_request_target` or a privileged `workflow_run` job. Do not add a deployment token to PR checks to make previews convenient. Do not use a production-connected self-hosted runner for outside contributions. Treat proposed workflow and dependency changes as executable code.

The existing `deploy.yml` remains separate and unchanged. Its push/daily/manual behavior and opt-in deployment switch are documented in `DEPLOY.md`. Merging to `main` can publish when that switch is enabled. A new PR check is not permission to enable it.

## Owner setup, separately authorized

Before inviting collaborators or claiming these controls are enforced, the repository owner should:

1. Confirm the existing repository, visibility, organization policy and actual trusted reviewers. Do not use guessed usernames or empty CODEOWNERS entries.
2. Protect `main` with required PRs and the **PR source checks** status, disallow force pushes/deletion, and decide who can bypass protections. Add required human/code-owner review where staffing and the GitHub plan support it. A PR author cannot provide their own approving review; a sole maintainer still needs deliberate manual review rather than a fictitious second reviewer.
3. Add CODEOWNERS with verified identities for sensitive paths above and require its review where supported. A CODEOWNERS file alone does not require approval.
4. Give contributors the least repository access needed. Repository writers can potentially obtain repository secrets through workflows; do not assume Write is a content-only permission.
5. Where supported, put scoped Cloudflare deployment secrets in a protected deployment environment restricted to reviewed `main` commits and authorized reviewers. Confirm plan/visibility support before relying on this. The current workflow has not been converted to environment-protected deployment by this harness.
6. Keep DNS, database administration/migrations and SMTP credentials separate from ordinary deployment. Never share a global Cloudflare API key or put a Supabase service-role key in the frontend.
7. Keep changes reversible and record who owns the repository, deployment, databases and email. Revoke obsolete access when organizers rotate.

Provisioning, permission changes, merging and deployment each require appropriate authorization. The owner's release procedure remains [DEPLOY.md](../../DEPLOY.md), including real form/auth/email verification and a separate production cutover decision.

## Sources

- [GitHub secure workflow use](https://docs.github.com/en/actions/reference/security/secure-use)
- [Why untrusted PR code must not use privileged pull_request_target](https://docs.github.com/en/actions/reference/security/securely-using-pull_request_target)
- [Protected branches and plan availability](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches)
- [Deployment environments and plan limitations](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
