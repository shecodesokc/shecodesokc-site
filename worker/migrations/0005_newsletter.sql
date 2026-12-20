-- Newsletter mailing list with double opt-in.
-- Separate from form_submissions, which are purged after the retention window.
-- Tokens are stored only as SHA-256 hashes. The unsubscribe token is derived
-- (HMAC of the subscriber id and a server secret), so issue emails can rebuild
-- the link without storing the token itself.
CREATE TABLE IF NOT EXISTS newsletter_subscribers (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
  confirm_token_hash TEXT,
  confirm_expires_at INTEGER,
  confirm_sent_at INTEGER,
  unsubscribe_token_hash TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'footer',
  is_test INTEGER NOT NULL DEFAULT 0 CHECK (is_test IN (0, 1)),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  confirmed_at INTEGER,
  unsubscribed_at INTEGER
);
CREATE INDEX IF NOT EXISTS newsletter_subscribers_status ON newsletter_subscribers(status);
CREATE INDEX IF NOT EXISTS newsletter_subscribers_confirm ON newsletter_subscribers(confirm_token_hash);
CREATE INDEX IF NOT EXISTS newsletter_subscribers_unsub ON newsletter_subscribers(unsubscribe_token_hash);

-- One row per send attempt to one recipient, so a retried or repeated send of
-- the same issue never emails the same person twice.
CREATE TABLE IF NOT EXISTS newsletter_issues (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('test', 'live')),
  created_by TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  finished_at INTEGER,
  sent_count INTEGER NOT NULL DEFAULT 0,
  failed_count INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS newsletter_deliveries (
  issue_id TEXT NOT NULL,
  email TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('sending', 'sent', 'failed')),
  error_code TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (issue_id, email)
);
