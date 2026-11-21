CREATE TABLE players (
  discord_id TEXT PRIMARY KEY REFERENCES fighters(discord_id),
  display_name TEXT NOT NULL,
  avatar TEXT,
  character_id TEXT,
  updated_at INTEGER NOT NULL DEFAULT 0,
  moderated INTEGER NOT NULL DEFAULT 0 CHECK (moderated IN (0,1))
);
INSERT INTO players (discord_id, display_name) SELECT discord_id, username FROM fighters;

CREATE TABLE fights (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  a TEXT NOT NULL REFERENCES players(discord_id),
  b TEXT NOT NULL REFERENCES players(discord_id),
  a_character TEXT NOT NULL,
  b_character TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('manual','automated')),
  ranked INTEGER NOT NULL CHECK (ranked IN (0,1)),
  theme TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('pending','active','finished','declined','cancelled')),
  rules TEXT NOT NULL,
  hp_a INTEGER NOT NULL CHECK (hp_a >= 0),
  hp_b INTEGER NOT NULL CHECK (hp_b >= 0),
  round INTEGER NOT NULL DEFAULT 1,
  pick_a TEXT CHECK (pick_a IN ('HIGH','MID','LOW')),
  pick_b TEXT CHECK (pick_b IN ('HIGH','MID','LOW')),
  winner TEXT CHECK (winner IN (a,b)),
  reason TEXT,
  deadline INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  finished_at INTEGER,
  commitment TEXT UNIQUE,
  secret_seed TEXT UNIQUE,
  wager INTEGER NOT NULL DEFAULT 0 CHECK (wager >= 0),
  CHECK (a <> b),
  CHECK ((mode = 'manual' AND commitment IS NULL AND secret_seed IS NULL) OR
    (mode = 'automated' AND commitment IS NOT NULL AND secret_seed IS NOT NULL))
);
CREATE INDEX fights_deadline ON fights(state,deadline);
CREATE INDEX fights_a ON fights(guild_id,a,created_at DESC);
CREATE INDEX fights_b ON fights(guild_id,b,created_at DESC);
CREATE UNIQUE INDEX fights_pending_pair ON fights(guild_id,min(a,b),max(a,b)) WHERE state='pending';

CREATE TABLE fight_rounds (
  fight_id TEXT NOT NULL REFERENCES fights(id),
  round INTEGER NOT NULL CHECK (round > 0),
  pick_a TEXT NOT NULL CHECK (pick_a IN ('HIGH','MID','LOW')),
  pick_b TEXT NOT NULL CHECK (pick_b IN ('HIGH','MID','LOW')),
  damage_a INTEGER NOT NULL CHECK (damage_a >= 0),
  damage_b INTEGER NOT NULL CHECK (damage_b >= 0),
  hp_a INTEGER NOT NULL CHECK (hp_a >= 0),
  hp_b INTEGER NOT NULL CHECK (hp_b >= 0),
  result TEXT,
  winner TEXT,
  narration TEXT NOT NULL,
  resolved_at INTEGER NOT NULL,
  next_deadline INTEGER NOT NULL,
  PRIMARY KEY (fight_id,round)
);
CREATE TRIGGER fight_round_applied AFTER INSERT ON fight_rounds BEGIN
  UPDATE fights SET hp_a=NEW.hp_a, hp_b=NEW.hp_b, round=round+1,
    pick_a=NULL, pick_b=NULL, winner=NEW.winner, reason=NEW.result,
    state=CASE WHEN NEW.result IS NULL THEN 'active' ELSE 'finished' END,
    finished_at=CASE WHEN NEW.result IS NULL THEN NULL ELSE NEW.resolved_at END,
    deadline=NEW.next_deadline
  WHERE id=NEW.fight_id AND state='active' AND round=NEW.round;
END;

CREATE TABLE administrative_roles (
  guild_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('administrator','sponsor')),
  PRIMARY KEY (guild_id,user_id,role)
);
CREATE TABLE administrative_audit_logs (
  id TEXT PRIMARY KEY,
  guild_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  occurred_at INTEGER NOT NULL
);
