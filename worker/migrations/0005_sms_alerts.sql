-- Counts accepted SMS alerts for one rolling hour.
-- A row is a kind and a time. It has no phone number and no submission contents.
CREATE TABLE IF NOT EXISTS sms_alerts (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('ask', 'job', 'volunteer', 'newsletter', 'project'))
);
CREATE INDEX IF NOT EXISTS sms_alerts_created ON sms_alerts(created_at);
