CREATE INDEX pair_us_daily_entries
  ON game_entries(user_id, game, created_at, state);
