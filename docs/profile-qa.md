# Profile lifecycle and ticket QA

## Source changes

- The profile editor now lives in `src/lib/profile-editor.ts`, with its dependencies injectable for offline testing. `src/pages/work/me.astro` connects it to the existing public Supabase client.
- Auth notifications update local state synchronously and defer profile requests until after the auth callback. This avoids making SDK calls while Supabase holds its auth lock. See [Supabase's troubleshooting note](https://supabase.com/kb/troubleshooting/why-is-my-supabase-api-call-not-returning-PGzXw0).
- Switching accounts or signing out immediately clears profile fields, status messages, and the prior email. Request generations prevent late loads, saves or deletions from changing a newer account's interface.
- Same-user auth refreshes preserve unsaved edits instead of reloading over them.
- A failed profile load leaves editing disabled and exposes a retry button. It cannot silently become an empty editable profile and overwrite an existing record.
- Save, delete, sign-in and sign-out errors are handled without leaving controls stuck. Repeated clicks are guarded while requests are pending. Deleting restores `work_style: any` and the default visible checkbox.
- The public directory handles both returned SDK errors and thrown exceptions. Member text and link attributes are HTML-escaped.
- The event ticket uses the existing deep-pink token with fully opaque white text. Calculated contrast is 5.91:1 on the base and 5.09:1 on the light decorative circle. The decoration cannot intercept input, and the ticket has a white keyboard-focus outline.

These changes do not modify Supabase schema, row-level security, accounts, credentials or deployment state. Client-side guards do not replace database authorization.

## Reproducible offline checks

Run with Node 24:

```sh
node --test tests/profile-editor.test.mjs tests/profile-list.test.mjs tests/ticket-contrast.test.mjs
```

All 29 checks passed on 2026-10-30: 23 editor lifecycle tests, four directory tests, and two contrast/headline checks. Tests use a fake Supabase client and DOM or a local VM; no account, network service or real member data is involved. The public-directory harness uses Node's built-in `stripTypeScriptTypes`, which currently emits an experimental-feature warning.

Coverage includes auth-callback lock safety, late initialization, cross-account loads, signed-out races, token refreshes, load retries, returned and thrown errors, stale save completion, duplicate actions, required-field validation, delete cancellation, default restoration and listener cleanup.

An aggregate `node --test` run also passed all 72 tests present at the time, including the concurrent forms and thumbnail suites. A no-keys `npm run build -- --outDir ../profile-qa-dist` succeeded with all 11 pages. That isolated build overlapped typography work and warned about four not-yet-present font files; the typography owner was notified. Its output is a QA snapshot, not a release artifact.

## Remaining integration checks

- Verify configured magic-link delivery and redirects against the authorized Supabase project.
- Test RLS using separate real test identities before production launch. The mocks do not establish backend authorization or email delivery.
- Check offline/slow network behavior and full browser keyboard/screen-reader interaction with a configured profile.
- Run the final aggregate build and rendered review after concurrent source changes settle; a successful Astro build is not a comprehensive TypeScript check.

The existing private preview remains a design review with account features disabled. No real profile submission was sent during this work.
