# SheCodesOKC newsletter

The footer signup can run a double opt-in mailing list from `hello@shecodesokc.com`.

## Pieces

- `worker/newsletter.mjs`: signup confirmation, `/newsletter/confirm`, `/newsletter/unsubscribe`, and the organizer page `/admin/newsletter`.
- `worker/migrations/0005_newsletter.sql`: `newsletter_subscribers`, `newsletter_issues`, `newsletter_deliveries`. Separate from `form_submissions`, which are purged after the retention window.
- `newsletter-mailer/`: Worker `shecodesokc-newsletter-mailer`. Pages cannot hold a `send_email` binding, so the site calls this Worker through the `NEWSLETTER_MAILER` service binding. It has no public URL and only sends from `hello@shecodesokc.com`.
- `hello@shecodesokc.com` is forwarded by Cloudflare Email Routing to the owner's Gmail, so replies arrive there.

## Switches

| Setting | Where | Meaning |
| --- | --- | --- |
| `NEWSLETTER_CONFIRM_ENABLED` | Pages var | `true` sends a confirmation email after a footer signup. |
| `ALLOW_PUBLIC_SIGNUP_EMAIL` | mailer var | `false` lets confirmation and test emails go only to `shandaokcwebdev@gmail.com` and its `+` aliases. |
| `NEWSLETTER_SEND_ENABLED` | Pages var | `true` allows sending an issue to confirmed subscribers. |
| `ALLOW_SUBSCRIBER_ISSUES` | mailer var | `false` refuses every issue addressed to subscribers. |
| `NEWSLETTER_POSTAL_ADDRESS` | Pages var | Postal address for the issue footer. Issues to subscribers are refused while it is unset. |
| `NEWSLETTER_TEST_ALLOWLIST` | Pages var | Extra test addresses (must be `is_test = 1` rows) that also get "Send test to me". |

Deploy the mailer with `npx wrangler deploy` from `newsletter-mailer/`.

## Sending an issue

1. Sign in with an organizer account (`ADMIN_EMAILS` plus `users.is_admin = 1`).
2. Open `https://shecodesokc.com/admin/newsletter`.
3. Write a subject and message, then press **Send test to me**.
4. When sending is switched on and a postal address is set, tick the confirmation box and press **Send to subscribers**. Only confirmed subscribers get it. Sending the same issue again skips anyone who already received it.

Every issue includes an unsubscribe link and `List-Unsubscribe` / `List-Unsubscribe-Post` headers. There is no open or click tracking.
