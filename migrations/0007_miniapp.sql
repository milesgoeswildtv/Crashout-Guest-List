CREATE TABLE mini_identities (
  provider TEXT NOT NULL CHECK(provider IN ('telegram','discord','development')),
  subject TEXT NOT NULL,
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  linked_at INTEGER NOT NULL,
  PRIMARY KEY(provider,subject),
  UNIQUE(player_id,provider)
);
CREATE TABLE mini_sessions (
  token_hash TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  provider TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX mini_sessions_expiry ON mini_sessions(expires_at);
CREATE TABLE mini_auth_proofs (
  token_hash TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
CREATE INDEX mini_auth_expiry ON mini_auth_proofs(expires_at);
CREATE TABLE mini_oauth (
  state_hash TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  link_player TEXT REFERENCES players(discord_id),
  expires_at INTEGER NOT NULL
);
CREATE TABLE mini_libraries (
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  fighter_id TEXT NOT NULL,
  PRIMARY KEY(player_id,fighter_id)
);
CREATE TABLE mini_privacy (
  player_id TEXT PRIMARY KEY REFERENCES players(discord_id),
  discoverable INTEGER NOT NULL DEFAULT 1 CHECK(discoverable IN (0,1))
);
CREATE TABLE mini_blocks (
  owner TEXT NOT NULL REFERENCES players(discord_id),
  other TEXT NOT NULL REFERENCES players(discord_id),
  PRIMARY KEY(owner,other),
  CHECK(owner<>other)
);
CREATE TABLE mini_limits (
  bucket TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE TABLE mini_invites (
  id TEXT PRIMARY KEY,
  code TEXT UNIQUE NOT NULL,
  owner TEXT NOT NULL REFERENCES players(discord_id),
  fighter TEXT NOT NULL,
  mode TEXT NOT NULL CHECK(mode IN ('manual','automated')),
  public INTEGER NOT NULL CHECK(public IN (0,1)),
  expires_at INTEGER NOT NULL,
  state TEXT NOT NULL DEFAULT 'open' CHECK(state IN ('open','claimed','cancelled')),
  claimed_by TEXT REFERENCES players(discord_id)
);
CREATE INDEX mini_invite_owner ON mini_invites(owner,expires_at);
CREATE TABLE mini_fights (
  fight_id TEXT PRIMARY KEY REFERENCES fights(id),
  public INTEGER NOT NULL DEFAULT 0 CHECK(public IN (0,1)),
  practice_seed TEXT UNIQUE
);
CREATE TABLE mini_sponsors (
  player_id TEXT PRIMARY KEY REFERENCES players(discord_id),
  name TEXT NOT NULL,
  approved_by TEXT NOT NULL REFERENCES players(discord_id),
  approved_at INTEGER NOT NULL
);
CREATE TABLE mini_tournaments (
  event_id TEXT PRIMARY KEY REFERENCES tournaments(id),
  code TEXT UNIQUE NOT NULL,
  public INTEGER NOT NULL CHECK(public IN (0,1)),
  sponsor_exempt INTEGER NOT NULL CHECK(sponsor_exempt IN (0,1))
);
CREATE TABLE mini_tournament_round_modes (
  bracket_id TEXT PRIMARY KEY REFERENCES tournament_brackets(id),
  mode TEXT NOT NULL CHECK(mode IN ('manual','automated'))
);
CREATE TABLE mini_event_views (
  event_id TEXT NOT NULL REFERENCES tournaments(id),
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  PRIMARY KEY(event_id,player_id)
);
CREATE TABLE mini_reports (
  id TEXT PRIMARY KEY,
  reporter TEXT NOT NULL REFERENCES players(discord_id),
  reported TEXT NOT NULL REFERENCES players(discord_id),
  detail TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE mini_queue_choices (
  player_id TEXT PRIMARY KEY REFERENCES players(discord_id),
  fighter_id TEXT NOT NULL
);
CREATE TABLE mini_queue_requests (
  id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL
);
