PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS fighters (
  discord_id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  fighter_name TEXT NOT NULL,
  theme TEXT NOT NULL DEFAULT 'underground',
  hp INTEGER NOT NULL DEFAULT 100,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  xp INTEGER NOT NULL DEFAULT 0,
  streak INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS guild_settings (
  guild_id TEXT PRIMARY KEY,
  theme TEXT NOT NULL DEFAULT 'underground',
  updated_by TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS challenges (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  challenger_id TEXT NOT NULL,
  opponent_id TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','accepted','declined','completed')),
  theme TEXT NOT NULL DEFAULT 'underground',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  challenger_id TEXT NOT NULL,
  opponent_id TEXT NOT NULL,
  winner_id TEXT,
  loser_id TEXT,
  theme TEXT NOT NULL,
  narration_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_fighters_wins ON fighters(wins DESC, xp DESC);
CREATE INDEX IF NOT EXISTS idx_challenges_opponent ON challenges(guild_id, opponent_id, status);
CREATE INDEX IF NOT EXISTS idx_matches_guild ON matches(guild_id, created_at DESC);
