CREATE TABLE mini_network_accounts (
  subject TEXT PRIMARY KEY,
  player_id TEXT NOT NULL UNIQUE REFERENCES players(discord_id)
);

CREATE TABLE mini_network_oauth (
  state_hash TEXT PRIMARY KEY,
  verifier TEXT NOT NULL,
  nonce TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX mini_network_oauth_expiry ON mini_network_oauth(expires_at);
