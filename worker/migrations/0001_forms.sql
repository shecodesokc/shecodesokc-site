-- Private organizer data. No public read API is provided by the form Worker.
CREATE TABLE IF NOT EXISTS form_submissions (
  id TEXT PRIMARY KEY,
  form_name TEXT NOT NULL CHECK (form_name IN ('ask', 'job', 'volunteer', 'newsletter')),
  fields_json TEXT NOT NULL CHECK (json_valid(fields_json)),
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  client_hash TEXT NOT NULL,
  dedupe_hash TEXT NOT NULL,
  notification_state TEXT NOT NULL CHECK (notification_state IN ('manual', 'pending', 'sending', 'sent', 'failed')),
  notification_attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER NOT NULL DEFAULT 0,
  lease_until INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS form_client_time ON form_submissions(client_hash, created_at);
CREATE INDEX IF NOT EXISTS form_dedupe_time ON form_submissions(dedupe_hash, created_at);
CREATE INDEX IF NOT EXISTS form_created ON form_submissions(created_at);
CREATE INDEX IF NOT EXISTS form_expiry ON form_submissions(expires_at);
CREATE INDEX IF NOT EXISTS form_outbox ON form_submissions(notification_state, next_attempt_at, lease_until);
