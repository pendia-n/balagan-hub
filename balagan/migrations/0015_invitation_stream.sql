ALTER TABLE pair_invitations ADD COLUMN shown INTEGER NOT NULL DEFAULT 0;
ALTER TABLE pair_invitations ADD COLUMN shown_until INTEGER NOT NULL DEFAULT 0;
CREATE INDEX IF NOT EXISTS pair_invitations_stream ON pair_invitations(shown,shown_until,id);
