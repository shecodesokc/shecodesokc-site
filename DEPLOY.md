# Deploy shecodesokc.com on Cloudflare

This document covers deploying the SheCodesOKC website to the Cloudflare Pages project `shecodesokc-review` in account `654112d81f87fe7574bf151b1e730ddc`.

## Current status

The site is live at:
- Production: https://shecodesokc.com
- Preview: https://shecodesokc-review.pages.dev

## Prerequisites

### Required access

1. **Cloudflare account access** to account ID `654112d81f87fe7574bf151b1e730ddc` with permissions:
   - Workers & Pages: Edit
   - D1: Edit
   - Turnstile: Edit (for creating/managing widgets)
   
2. **GitHub repository access** with permissions to:
   - Push to `main` branch
   - Manage repository secrets and variables

3. **Supabase project access** for the member profiles feature

### Required API token permissions

Create a scoped Cloudflare API token from the official **Edit Cloudflare Workers** template with:
- Account: `654112d81f87fe7574bf151b1e730ddc` only
- Zone: None (no DNS changes through this token)
- Permissions:
  - Account > Workers Scripts: Edit
  - Account > Workers Routes: Edit  
  - Account > D1: Edit

## Step 1: Create the D1 database

```bash
# Create the forms database
npx wrangler d1 create shecodesokc-forms

# Note the database_id from the output and update wrangler.jsonc
```

Update `wrangler.jsonc` with the actual database ID:

```jsonc
"d1_databases": [
  {
    "binding": "FORMS_DB",
    "database_name": "shecodesokc-forms",
    "database_id": "YOUR_ACTUAL_DATABASE_ID",  // Replace this
    "migrations_dir": "worker/migrations"
  }
]
```

## Step 2: Apply D1 migrations

```bash
# Apply the forms table migration
npx wrangler d1 migrations apply shecodesokc-forms --remote
```

Verify the migration succeeded:

```bash
npx wrangler d1 execute shecodesokc-forms --remote --command "SELECT name FROM sqlite_master WHERE type='table'"
```

Expected output: `form_submissions`

## Step 3: Create Cloudflare Turnstile widget

1. Go to [dash.cloudflare.com](https://dash.cloudflare.com) > Account > Turnstile
2. Click "Add site"
3. Configure:
   - Site name: `shecodesokc`
   - Domains: `shecodesokc.com`, `shecodesokc-review.pages.dev`
   - Widget mode: Managed (recommended) or Invisible
4. Copy the **Site Key** (public) and **Secret Key** (private)

## Step 4: Set Worker secrets

```bash
# Generate a secure rate limit secret (at least 32 characters)
openssl rand -base64 32

# Set the secrets
npx wrangler secret put FORM_RATE_LIMIT_SECRET
# Paste your generated secret

npx wrangler secret put TURNSTILE_SECRET_KEY
# Paste the Turnstile secret key from Step 3
```

## Step 5: Configure GitHub repository

### Repository secrets (Settings > Secrets and variables > Actions > Secrets)

| Name | Value |
|------|-------|
| `CLOUDFLARE_ACCOUNT_ID` | `654112d81f87fe7574bf151b1e730ddc` |
| `CLOUDFLARE_API_TOKEN` | Your scoped API token |
| `PUBLIC_SUPABASE_URL` | Your Supabase project URL |
| `PUBLIC_SUPABASE_ANON_KEY` | Your Supabase anon key (public) |

### Repository variables (Settings > Secrets and variables > Actions > Variables)

| Name | Value |
|------|-------|
| `CLOUDFLARE_PREVIEW_DEPLOY_ENABLED` | `true` |
| `PUBLIC_FORMS_ENABLED` | `true` (or omit, enabled by default) |
| `PUBLIC_TURNSTILE_SITE_KEY` | Your Turnstile site key from Step 3 |

## Step 6: Configure Supabase

### Database schema

Run the schema in Supabase SQL Editor (if not already done):

```sql
-- See supabase/schema.sql for the complete schema
```

### Authentication settings

1. Go to your Supabase project > Authentication > URL Configuration
2. Set Site URL: `https://shecodesokc.com`
3. Add Redirect URLs:
   - `https://shecodesokc.com/work/me`
   - `https://shecodesokc-review.pages.dev/work/me`

### Email configuration

Supabase's default email sender only works for project team members. For production:

1. Go to Authentication > Email Templates
2. Configure custom SMTP (Settings > Auth > SMTP Settings) with your email provider
3. Or set up a Supabase Auth Hook for email delivery

## Step 7: Deploy

### Option A: Deploy via GitHub Actions

Push to `main` and the workflow will automatically:
1. Run tests
2. Build the site
3. Deploy to Cloudflare

### Option B: Deploy manually

```bash
# Install dependencies
npm ci

# Build the site
PUBLIC_SUPABASE_URL=your_url \
PUBLIC_SUPABASE_ANON_KEY=your_key \
PUBLIC_TURNSTILE_SITE_KEY=your_site_key \
npm run build

# Deploy
npx wrangler deploy --config wrangler.jsonc
```

## Step 8: Remove the preview banner

If the site shows a "Design preview" banner, check for:

1. **Cloudflare Access rule**: Go to Account > Zero Trust > Access > Applications and remove any preview-only access rules
2. **Custom headers**: Check Workers & Pages > shecodesokc-review > Settings > Headers for any injected banner
3. **Environment variables**: Ensure no `PREVIEW_MODE` or similar variable is set

## Step 9: Verify deployment

### Forms verification

1. Submit each form type (ask, job, volunteer, newsletter)
2. Check submissions arrive in D1:
   ```bash
   npx wrangler d1 execute shecodesokc-forms --remote --command "SELECT form_name, count(*) FROM form_submissions GROUP BY form_name"
   ```
3. Verify Turnstile challenges appear and work

### Profiles verification

1. Go to `/work/me` and request a sign-in link
2. Check email arrives (may need custom SMTP)
3. Click link, verify redirect works
4. Create, edit, hide, and delete a test profile
5. Verify profile appears/disappears from `/work` list

### Rate limiting verification

Submit 6 forms quickly from the same IP; the 6th should be rate-limited (429 response).

## Troubleshooting

### Forms return 503 "unavailable"

Check Worker configuration:
```bash
npx wrangler secret list
```

Required secrets: `FORM_RATE_LIMIT_SECRET`, `TURNSTILE_SECRET_KEY`

### Turnstile fails to load

1. Verify domain is added to Turnstile widget settings
2. Check browser console for CSP errors
3. Verify `PUBLIC_TURNSTILE_SITE_KEY` is set at build time

### Sign-in emails not arriving

1. Check Supabase Auth logs for delivery errors
2. Configure custom SMTP in Supabase settings
3. Verify redirect URL is in allowed list

### D1 queries fail

```bash
# Check database exists
npx wrangler d1 list

# Check migrations applied
npx wrangler d1 execute shecodesokc-forms --remote --command "SELECT name FROM sqlite_master WHERE type='table'"
```

## Maintenance

### View form submissions

See [docs/organizer-queries.md](docs/organizer-queries.md) for SQL queries to review submissions.

### Scheduled tasks

The Worker runs a maintenance cron every 10 minutes to:
- Delete expired submissions (older than `FORM_RETENTION_DAYS`)
- Retry failed webhook notifications

### Backup submissions

Before changing retention or deleting data:
```bash
npx wrangler d1 execute shecodesokc-forms --remote --command "SELECT * FROM form_submissions" --json > backup-$(date +%Y%m%d).json
```

## Security notes

- Never commit API tokens, secret keys, or database credentials
- The Supabase anon key is intentionally public; security relies on Row Level Security
- Form submissions are retained for 30 days by default
- IP addresses are hashed, not stored in plain text
- Turnstile provides bot protection without tracking users
