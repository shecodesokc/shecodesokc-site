-- Signup does not grant admin. is_admin stays 0 until an operator sets it.
-- ADMIN_EMAILS is only an allowlist. Both checks are required.
ALTER TABLE users ADD COLUMN is_admin INTEGER NOT NULL DEFAULT 0;
