ALTER TABLE pair_invitations ADD COLUMN target_game TEXT NOT NULL DEFAULT 'pair-us';
CREATE INDEX IF NOT EXISTS pair_invitations_game_round ON pair_invitations(target_game,round);
