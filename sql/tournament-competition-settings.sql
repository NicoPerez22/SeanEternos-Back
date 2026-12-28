CREATE TABLE IF NOT EXISTS tournament_competition_settings (
  tournamentId INT NOT NULL PRIMARY KEY,
  promotionCount SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  relegationCount SMALLINT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_competition_settings_tournament
    FOREIGN KEY (tournamentId) REFERENCES tournament(id) ON DELETE CASCADE
) ENGINE=InnoDB;
