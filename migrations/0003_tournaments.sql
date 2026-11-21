CREATE TABLE tournaments (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  sponsor TEXT NOT NULL,
  artwork TEXT,
  mode TEXT NOT NULL CHECK (mode IN ('manual','automated')),
  capacity INTEGER NOT NULL CHECK (capacity BETWEEN 2 AND 32),
  entry_ends INTEGER NOT NULL,
  third_place INTEGER NOT NULL CHECK (third_place IN (0,1)),
  state TEXT NOT NULL CHECK (state IN ('draft','open','closed','active','finished','cancelled')),
  rules TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER
);
CREATE INDEX tournaments_guild ON tournaments(guild_id,created_at DESC);
CREATE TABLE tournament_entries (
  tournament_id TEXT NOT NULL REFERENCES tournaments(id),
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  joined_at INTEGER NOT NULL,
  PRIMARY KEY(tournament_id,player_id)
);
CREATE TABLE tournament_brackets (
  id TEXT PRIMARY KEY,
  tournament_id TEXT NOT NULL REFERENCES tournaments(id),
  round INTEGER NOT NULL,
  position INTEGER NOT NULL,
  parent_a TEXT REFERENCES tournament_brackets(id),
  parent_b TEXT REFERENCES tournament_brackets(id),
  player_a TEXT REFERENCES players(discord_id),
  player_b TEXT REFERENCES players(discord_id),
  fight_id TEXT REFERENCES fights(id),
  winner TEXT REFERENCES players(discord_id),
  loser TEXT REFERENCES players(discord_id),
  state TEXT NOT NULL CHECK (state IN ('waiting','ready','active','finished')),
  attempt INTEGER NOT NULL DEFAULT 1,
  UNIQUE(tournament_id,round,position)
);
CREATE TABLE tournament_matches (
  bracket_id TEXT NOT NULL REFERENCES tournament_brackets(id),
  fight_id TEXT PRIMARY KEY REFERENCES fights(id),
  attempt INTEGER NOT NULL,
  UNIQUE(bracket_id,attempt)
);
CREATE TABLE tournament_placements (
  tournament_id TEXT NOT NULL REFERENCES tournaments(id),
  place INTEGER NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  PRIMARY KEY(tournament_id,place),
  UNIQUE(tournament_id,player_id)
);
CREATE TABLE tournament_prizes (
  tournament_id TEXT NOT NULL REFERENCES tournaments(id),
  place INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('credits','sponsor_item')),
  label TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK (amount >= 0),
  PRIMARY KEY(tournament_id,place)
);
CREATE TABLE tournament_payouts (
  tournament_id TEXT NOT NULL,
  place INTEGER NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  approved_by TEXT NOT NULL,
  approved_at INTEGER NOT NULL,
  PRIMARY KEY(tournament_id,place),
  FOREIGN KEY (tournament_id,place) REFERENCES tournament_prizes(tournament_id,place)
);
CREATE TRIGGER tournament_payout_posted AFTER INSERT ON tournament_payouts BEGIN
  INSERT INTO currency_transactions
    SELECT 'tournament:'||NEW.tournament_id||':'||NEW.place,NEW.player_id,amount,'tournament_reward',NEW.tournament_id,NEW.approved_at
    FROM tournament_prizes WHERE tournament_id=NEW.tournament_id AND place=NEW.place AND kind='credits';
END;

CREATE TABLE featured_fights (
  guild_id TEXT NOT NULL,
  day TEXT NOT NULL,
  fight_id TEXT NOT NULL REFERENCES fights(id),
  PRIMARY KEY(guild_id,day)
);
