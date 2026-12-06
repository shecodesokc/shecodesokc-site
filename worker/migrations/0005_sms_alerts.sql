-- Hourly cap for organizer text alerts. Rows store a time and a form kind only.
-- No phone number, name, email, or message body is written here.
CREATE TABLE IF NOT EXISTS sms_alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  created_at INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('ask', 'job', 'volunteer', 'newsletter', 'project'))
);
CREATE INDEX IF NOT EXISTS sms_alerts_created ON sms_alerts(created_at);
