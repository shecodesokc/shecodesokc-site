-- Project submissions stay private. status starts at pending.
-- Approving or rejecting a row does not publish it on the site.
-- email is for an organizer reply only. image_url is an https screenshot link, not a file.
CREATE TABLE IF NOT EXISTS project_submissions (
  id TEXT PRIMARY KEY,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  title TEXT NOT NULL,
  project_url TEXT NOT NULL,
  description TEXT NOT NULL,
  image_url TEXT,
  social TEXT,
  consent TEXT NOT NULL CHECK (consent = 'yes'),
  created_at INTEGER NOT NULL,
  reviewed_at INTEGER,
  client_hash TEXT NOT NULL,
  dedupe_hash TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS project_status_time ON project_submissions(status, created_at);
CREATE INDEX IF NOT EXISTS project_client_time ON project_submissions(client_hash, created_at);
CREATE INDEX IF NOT EXISTS project_dedupe_time ON project_submissions(dedupe_hash, created_at);
