-- Member accounts and work profiles. Passwords are PBKDF2 hashes, never plaintext.
-- Session tokens are stored only as SHA-256 hashes. There is no public export API.
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE INDEX IF NOT EXISTS sessions_expiry ON sessions(expires_at);

CREATE TABLE IF NOT EXISTS work_profiles (
  user_id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
  headline TEXT NOT NULL CHECK (length(headline) BETWEEN 1 AND 120),
  looking_for TEXT CHECK (looking_for IS NULL OR length(looking_for) <= 400),
  skills TEXT CHECK (skills IS NULL OR length(skills) <= 300),
  location TEXT CHECK (location IS NULL OR length(location) <= 80),
  work_style TEXT NOT NULL DEFAULT 'any' CHECK (work_style IN ('in-person', 'hybrid', 'remote', 'any')),
  contact_email TEXT CHECK (contact_email IS NULL OR length(contact_email) <= 120),
  linkedin TEXT CHECK (linkedin IS NULL OR length(linkedin) <= 200),
  github TEXT CHECK (github IS NULL OR length(github) <= 200),
  website TEXT CHECK (website IS NULL OR length(website) <= 200),
  visible INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1)),
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS work_profiles_visible_idx ON work_profiles(visible, updated_at DESC);

CREATE TABLE IF NOT EXISTS auth_attempts (
  id TEXT PRIMARY KEY,
  client_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS auth_attempts_client ON auth_attempts(client_hash, created_at);
