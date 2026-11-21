CREATE TABLE currency_accounts (
  player_id TEXT PRIMARY KEY REFERENCES players(discord_id),
  balance INTEGER NOT NULL DEFAULT 0 CHECK (balance BETWEEN 0 AND 9007199254740991)
);
CREATE TABLE currency_transactions (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  delta INTEGER NOT NULL,
  reason TEXT NOT NULL,
  reference TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX transactions_player ON currency_transactions(player_id, created_at DESC);
CREATE TRIGGER currency_post AFTER INSERT ON currency_transactions BEGIN
  INSERT INTO currency_accounts(player_id) VALUES (NEW.player_id) ON CONFLICT(player_id) DO NOTHING;
  UPDATE currency_accounts SET balance=balance+NEW.delta WHERE player_id=NEW.player_id;
END;

CREATE TABLE shop_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 0),
  description TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0,1))
);
INSERT INTO shop_items (id,name,category,price,description) VALUES
  ('backroom-regular','Backroom Regular','profile',25,'Profile title'),
  ('door-list','On the Door List','profile',50,'Profile title'),
  ('last-call','Last Call','profile',75,'Profile title');

CREATE TABLE purchases (
  id TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  item_id TEXT NOT NULL REFERENCES shop_items(id),
  price INTEGER NOT NULL CHECK (price >= 0),
  created_at INTEGER NOT NULL,
  UNIQUE(player_id,item_id)
);
CREATE TABLE player_inventory (
  player_id TEXT NOT NULL REFERENCES players(discord_id),
  item_id TEXT NOT NULL REFERENCES shop_items(id),
  acquired_at INTEGER NOT NULL,
  equipped INTEGER NOT NULL DEFAULT 0 CHECK (equipped IN (0,1)),
  PRIMARY KEY(player_id,item_id)
);
CREATE TRIGGER purchase_completed AFTER INSERT ON purchases BEGIN
  INSERT INTO currency_transactions VALUES ('purchase:'||NEW.id,NEW.player_id,-NEW.price,'purchase',NEW.item_id,NEW.created_at);
  INSERT INTO player_inventory(player_id,item_id,acquired_at) VALUES (NEW.player_id,NEW.item_id,NEW.created_at);
END;

CREATE TRIGGER fight_wager_reserved AFTER UPDATE OF state ON fights
WHEN OLD.state='pending' AND NEW.state='active' AND NEW.wager>0 BEGIN
  INSERT INTO currency_transactions VALUES ('reserve:a:'||NEW.id,NEW.a,-NEW.wager,'wager_reserve',NEW.id,NEW.created_at);
  INSERT INTO currency_transactions VALUES ('reserve:b:'||NEW.id,NEW.b,-NEW.wager,'wager_reserve',NEW.id,NEW.created_at);
END;
CREATE TRIGGER fight_paid AFTER UPDATE OF state ON fights
WHEN OLD.state='active' AND NEW.state IN ('finished','cancelled') BEGIN
  INSERT INTO currency_transactions (id,player_id,delta,reason,reference,created_at)
    SELECT 'payout:'||NEW.id,NEW.winner,NEW.wager*2,'wager_win',NEW.id,NEW.finished_at
    WHERE NEW.winner IS NOT NULL AND NEW.wager>0;
  INSERT INTO currency_transactions (id,player_id,delta,reason,reference,created_at)
    SELECT 'refund:a:'||NEW.id,NEW.a,NEW.wager,'wager_refund',NEW.id,NEW.finished_at
    WHERE NEW.winner IS NULL AND NEW.wager>0
    UNION ALL
    SELECT 'refund:b:'||NEW.id,NEW.b,NEW.wager,'wager_refund',NEW.id,NEW.finished_at
    WHERE NEW.winner IS NULL AND NEW.wager>0;
END;
