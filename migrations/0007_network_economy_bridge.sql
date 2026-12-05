-- Development cutover inputs. Only a server-verified account link can populate this table.
CREATE TABLE network_economy_subjects (
  discord_id TEXT PRIMARY KEY REFERENCES players(discord_id),
  network_subject TEXT NOT NULL UNIQUE,
  verified_at INTEGER NOT NULL
);

CREATE TABLE network_economy_outbox (
  fight_id TEXT NOT NULL REFERENCES fights(id),
  network_subject TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('manual','automated')),
  outcome TEXT NOT NULL CHECK(outcome IN ('win','loss','draw')),
  occurred_at INTEGER NOT NULL,
  next_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK(attempts>=0),
  state TEXT NOT NULL DEFAULT 'pending' CHECK(state IN ('pending','sent','review')),
  PRIMARY KEY(fight_id,network_subject)
);
CREATE INDEX network_economy_outbox_pending ON network_economy_outbox(next_at,fight_id) WHERE state='pending';
CREATE INDEX network_economy_terminal_fights ON fights(finished_at,id) WHERE state='finished' AND wager=0;
