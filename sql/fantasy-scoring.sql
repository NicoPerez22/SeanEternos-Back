CREATE TABLE IF NOT EXISTS fantasy_starter_history (
  id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
  userId INT UNSIGNED NOT NULL,
  slot TINYINT UNSIGNED NOT NULL,
  playerId BIGINT UNSIGNED NOT NULL,
  clubId INT NOT NULL,
  selectedAt DATETIME(6) NOT NULL DEFAULT (UTC_TIMESTAMP(6)),
  INDEX ix_fantasy_history_cutoff (selectedAt, userId, slot),
  INDEX ix_fantasy_history_slot (userId, slot, selectedAt, id),
  CONSTRAINT fk_fantasy_history_lineup FOREIGN KEY (userId) REFERENCES fantasy_lineups(userId) ON DELETE CASCADE,
  CONSTRAINT chk_fantasy_history_slot CHECK (slot <= 6)
) ENGINE=InnoDB;

-- Existing selections start scoring from the next eligible cutoff, without backdating.
INSERT INTO fantasy_starter_history (userId, slot, playerId, clubId)
SELECT s.userId, s.slot, s.playerId, s.clubId
FROM fantasy_starters s
WHERE NOT EXISTS (
  SELECT 1 FROM fantasy_starter_history h WHERE h.userId = s.userId AND h.slot = s.slot
);
