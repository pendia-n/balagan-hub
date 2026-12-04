CREATE TABLE account_security (
 user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
 recovery_hash TEXT,
 password_changed_at INTEGER NOT NULL DEFAULT 0,
 version INTEGER NOT NULL DEFAULT 0,
 change_id TEXT
);
INSERT INTO account_security(user_id) SELECT id FROM users;
CREATE TABLE password_reset_challenges (
 digest TEXT PRIMARY KEY,
 user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
 version INTEGER NOT NULL,
 expires_at INTEGER NOT NULL
);
CREATE INDEX password_resets_expiry ON password_reset_challenges(expires_at);
