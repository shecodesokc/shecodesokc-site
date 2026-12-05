# Organizer queries for form submissions

Form submissions are stored in the D1 database `shecodesokc-forms` (`95386b12-d60e-4958-b0f2-afd898460a12`). Open `/admin` only after you sign in with an email listed in `ADMIN_EMAILS` and an operator has set `users.is_admin` to `1` for that account. Signup does not do that, because the address is not verified.

You can also inspect the database through the Cloudflare dashboard or Wrangler. Do not publish exports.

## Access submissions in Cloudflare Dashboard

1. Go to [dash.cloudflare.com](https://dash.cloudflare.com)
2. Select account ID `654112d81f87fe7574bf151b1e730ddc`
3. Navigate to Workers & Pages > D1 > `shecodesokc-forms`
4. Use the Console tab to run queries

## Common queries

### View recent submissions (last 7 days)

```sql
SELECT 
  id,
  form_name,
  json_extract(fields_json, '$.name') as name,
  json_extract(fields_json, '$.email') as email,
  datetime(created_at / 1000, 'unixepoch') as submitted_at,
  notification_state
FROM form_submissions
WHERE created_at > (strftime('%s', 'now') - 7 * 24 * 3600) * 1000
ORDER BY created_at DESC;
```

### View all newsletter signups

```sql
SELECT 
  json_extract(fields_json, '$.email') as email,
  datetime(created_at / 1000, 'unixepoch') as submitted_at
FROM form_submissions
WHERE form_name = 'newsletter'
ORDER BY created_at DESC;
```

### View volunteer applications

```sql
SELECT 
  json_extract(fields_json, '$.name') as name,
  json_extract(fields_json, '$.email') as email,
  json_extract(fields_json, '$.role') as role,
  json_extract(fields_json, '$.message') as message,
  datetime(created_at / 1000, 'unixepoch') as submitted_at
FROM form_submissions
WHERE form_name = 'volunteer'
ORDER BY created_at DESC;
```

### View job submissions (pending review)

```sql
SELECT 
  json_extract(fields_json, '$.company') as company,
  json_extract(fields_json, '$.title') as job_title,
  json_extract(fields_json, '$.location') as location,
  json_extract(fields_json, '$.url') as apply_url,
  json_extract(fields_json, '$.description') as description,
  json_extract(fields_json, '$.email') as contact_email,
  datetime(created_at / 1000, 'unixepoch') as submitted_at
FROM form_submissions
WHERE form_name = 'job'
ORDER BY created_at DESC;
```

### View contact/ask submissions

```sql
SELECT 
  json_extract(fields_json, '$.name') as name,
  json_extract(fields_json, '$.email') as email,
  json_extract(fields_json, '$.topic') as topic,
  json_extract(fields_json, '$.message') as message,
  datetime(created_at / 1000, 'unixepoch') as submitted_at
FROM form_submissions
WHERE form_name = 'ask'
ORDER BY created_at DESC;
```

### Export all submissions as JSON

```sql
SELECT 
  id,
  form_name,
  fields_json,
  datetime(created_at / 1000, 'unixepoch') as submitted_at,
  datetime(expires_at / 1000, 'unixepoch') as expires_at
FROM form_submissions
ORDER BY created_at DESC;
```

### Count submissions by form type

```sql
SELECT 
  form_name,
  count(*) as total,
  count(CASE WHEN created_at > (strftime('%s', 'now') - 7 * 24 * 3600) * 1000 THEN 1 END) as last_7_days
FROM form_submissions
GROUP BY form_name;
```

### Check failed notifications

```sql
SELECT 
  id,
  form_name,
  notification_state,
  notification_attempts,
  datetime(created_at / 1000, 'unixepoch') as submitted_at
FROM form_submissions
WHERE notification_state = 'failed'
ORDER BY created_at DESC;
```

## Using Wrangler CLI

You can also query the database using Wrangler from your terminal:

```bash
# List all submissions
npx wrangler d1 execute shecodesokc-forms --command "SELECT * FROM form_submissions ORDER BY created_at DESC LIMIT 20"

# Export to JSON file
npx wrangler d1 execute shecodesokc-forms --command "SELECT * FROM form_submissions" --json > submissions.json
```

## Project submissions

`/share` stores rows in `project_submissions`, not in `form_submissions`. Status starts at `pending`. Approving or rejecting a row at `/admin` does not publish it.

The `email` column is for an organizer reply. Do not put it on the website, in a social post, or in a public export. `image_url` is an https link to a screenshot. The form does not upload image files and does not use R2.

These rows are not deleted by the 30-day form purge.

```sql
SELECT
  id,
  status,
  name,
  email,
  title,
  project_url,
  description,
  image_url,
  social,
  datetime(created_at / 1000, 'unixepoch') as submitted_at,
  datetime(reviewed_at / 1000, 'unixepoch') as reviewed_at
FROM project_submissions
ORDER BY created_at DESC;
```

## Privacy notes

- Submissions are automatically deleted after 30 days (configurable via `FORM_RETENTION_DAYS`)
- IP addresses are hashed, not stored in plain text
- Do not share submission data publicly
- Newsletter signups require separate confirmation before adding to any mailing list
- Job submissions require manual review before publishing to the site
