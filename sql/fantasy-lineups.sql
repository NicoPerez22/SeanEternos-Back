CREATE TABLE IF NOT EXISTS fantasy_lineups (
  userId INT UNSIGNED NOT NULL PRIMARY KEY,
  weekStart DATE NOT NULL,
  changes TINYINT UNSIGNED NOT NULL DEFAULT 0,
  version INT UNSIGNED NOT NULL DEFAULT 0,
  CONSTRAINT fk_fantasy_lineup_user FOREIGN KEY (userId) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT chk_fantasy_weekly_changes CHECK (changes <= 2)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS fantasy_starters (
  userId INT UNSIGNED NOT NULL,
  slot TINYINT UNSIGNED NOT NULL,
  playerId BIGINT UNSIGNED NOT NULL,
  clubId INT NOT NULL,
  PRIMARY KEY (userId, slot),
  UNIQUE KEY uq_fantasy_player (userId, playerId),
  UNIQUE KEY uq_fantasy_club (userId, clubId),
  CONSTRAINT fk_fantasy_starter_lineup FOREIGN KEY (userId) REFERENCES fantasy_lineups(userId) ON DELETE CASCADE,
  CONSTRAINT fk_fantasy_starter_player FOREIGN KEY (playerId) REFERENCES players(id) ON DELETE CASCADE,
  CONSTRAINT fk_fantasy_starter_club FOREIGN KEY (clubId) REFERENCES teams(id) ON DELETE CASCADE,
  CONSTRAINT chk_fantasy_slot CHECK (slot <= 6)
) ENGINE=InnoDB;
