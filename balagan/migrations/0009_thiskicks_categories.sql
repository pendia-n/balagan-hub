ALTER TABLE thiskicks_pitches
  ADD COLUMN category TEXT NOT NULL DEFAULT 'recreational' CHECK (category IN ('balagan','recreational'));

CREATE INDEX thiskicks_pitches_category_order
  ON thiskicks_pitches(category,created_at,id);
