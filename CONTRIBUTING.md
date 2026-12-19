# Contributing to shecodesokc.com

Every change goes through a pull request. Nobody pushes to `main` directly.

## Make a change

1. Create a branch from `main`. On GitHub.com you can edit a file and pick
   "Create a new branch for this commit". Locally:
   `git switch -c your-name/short-description`
2. Make your edit. Most content is plain text; see "Editing content" in
   [README.md](README.md).
3. Optional, locally: `npm ci`, `npm test`, `npm run dev`.
4. Open a pull request into `main`.

## Preview it

When the pull request opens, GitHub Actions runs the tests and the build, then
deploys a preview. A bot comment on the pull request links to it, for example
`https://your-name-short-description.shecodesokc-review.pages.dev`. Every new
commit on the branch updates the same comment.

Forms and accounts are switched off in previews. Previews have no access to the
live database.

Pull requests from a fork run the checks but do not get a preview, because
GitHub does not give secrets to fork pull requests. Ask a maintainer to push
your branch to this repository if you need a preview.

## Get it merged

1. Ask for a review. One approving review is required.
2. Fix anything the checks or the reviewer flag. Push to the same branch.
3. A maintainer merges. Merging to `main` deploys to https://shecodesokc.com
   within a few minutes.

## Rules

- Never commit `.env` files, API tokens, or passwords. Secrets live in GitHub
  Actions secrets and on the Cloudflare Pages project.
- No access logging. Google Analytics 4 loads only after a visitor accepts the cookie notice (added 12-19-2026); no advertising trackers.
- Database changes (`worker/migrations/`) need an organizer to apply the
  migration before the code that uses it is merged. See [DEPLOY.md](DEPLOY.md).

## Undo a bad deploy

Revert the pull request on GitHub (the "Revert" button) and merge the revert.
For an instant rollback, an organizer opens Cloudflare dashboard → Workers &
Pages → shecodesokc-review → Deployments, picks the last good production
deployment, and chooses "Rollback to this deployment".
