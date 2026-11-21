CREATE TABLE quick_queue (
  guild_id TEXT NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  mode TEXT NOT NULL CHECK (mode IN ('manual','automated')),
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (guild_id,player_id)
);
CREATE INDEX quick_queue_ready ON quick_queue(guild_id,mode,expires_at);

CREATE VIEW competitive_results AS
SELECT f.id,f.guild_id,f.a,f.b,f.winner,f.reason,f.finished_at,
  CASE WHEN tm.fight_id IS NOT NULL THEN 1 ELSE 0 END AS tournament
FROM fights f LEFT JOIN tournament_matches tm ON tm.fight_id=f.id
WHERE f.state='finished' AND f.ranked=1 AND f.reason<>'timeout'
UNION ALL
SELECT id,guild_id,challenger_id,opponent_id,winner_id,'legacy',
  1000 * unixepoch(created_at),0 FROM matches;

CREATE VIEW ranked_results AS
SELECT id,guild_id,a,b,winner,reason,finished_at FROM (
  SELECT c.*,row_number() OVER (
    PARTITION BY guild_id,min(a,b),max(a,b),date(finished_at/1000,'unixepoch')
    ORDER BY finished_at,id
  ) AS encounter
  FROM competitive_results c WHERE tournament=0
) WHERE encounter=1
UNION ALL
SELECT id,guild_id,a,b,winner,reason,finished_at FROM competitive_results WHERE tournament=1;

CREATE TABLE discord_fight_messages (
  fight_id TEXT PRIMARY KEY REFERENCES fights(id),
  channel_id TEXT NOT NULL,
  message_id TEXT NOT NULL,
  published_state TEXT,
  published_round INTEGER
);
