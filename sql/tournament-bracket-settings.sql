CREATE TABLE IF NOT EXISTS tournament_bracket_settings (
  tournamentId INT NOT NULL,
  legs TINYINT UNSIGNED NOT NULL DEFAULT 1,
  PRIMARY KEY (tournamentId)
);

CREATE TABLE IF NOT EXISTS tournament_bracket_decisions (
  tieId INT NOT NULL PRIMARY KEY,
  winnerId INT NOT NULL
);
