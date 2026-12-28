ALTER TABLE tournament_competition_settings
  RENAME COLUMN playoffCount TO relegationPlayoffCount,
  ADD COLUMN promotionPlayoffCount SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER promotionCount;
