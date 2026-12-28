ALTER TABLE tournament_competition_settings
  ADD COLUMN playoffCount SMALLINT UNSIGNED NOT NULL DEFAULT 0 AFTER relegationCount;
