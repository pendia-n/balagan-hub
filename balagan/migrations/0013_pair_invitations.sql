CREATE TABLE IF NOT EXISTS pair_invitations(id INTEGER PRIMARY KEY AUTOINCREMENT,owner TEXT NOT NULL,username TEXT NOT NULL,message TEXT NOT NULL,round TEXT NOT NULL,expires INTEGER NOT NULL,created INTEGER NOT NULL DEFAULT (unixepoch()));
CREATE INDEX IF NOT EXISTS pair_invitations_expiry ON pair_invitations(expires);
