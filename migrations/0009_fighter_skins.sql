CREATE TABLE player_fighter_skins (
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  fighter_id TEXT NOT NULL,
  skin_id TEXT NOT NULL,
  PRIMARY KEY(player_id, fighter_id)
);

ALTER TABLE fights ADD COLUMN a_skin TEXT NOT NULL DEFAULT 'default';
ALTER TABLE fights ADD COLUMN b_skin TEXT NOT NULL DEFAULT 'default';
ALTER TABLE mini_queue_choices ADD COLUMN skin_id TEXT NOT NULL DEFAULT 'default';
ALTER TABLE mini_invites ADD COLUMN skin_id TEXT NOT NULL DEFAULT 'default';
