-- Anonymous, aggregate-only gacha statistics.
-- Applied automatically by functions/api/stats.ts on first use; kept here for reference.
-- One row per (contributor, game, pool); a new submission from the same player replaces the
-- previous one. `contributor` is HMAC-SHA256(STATS_PEPPER, sha256(uid)) — never a raw UID.
CREATE TABLE IF NOT EXISTS contributions (
  contributor TEXT NOT NULL,
  game TEXT NOT NULL,
  pool TEXT NOT NULL,
  pulls INTEGER NOT NULL,
  five INTEGER NOT NULL,
  pity_hist TEXT NOT NULL,      -- JSON array: count of 5★ obtained at pity i + 1
  wins INTEGER NOT NULL,
  losses INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,  -- unix seconds
  PRIMARY KEY (contributor, game, pool)
);

CREATE INDEX IF NOT EXISTS contributions_game_pool ON contributions (game, pool);

-- Holds the auto-generated HMAC pepper when no STATS_PEPPER secret is configured.
CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
