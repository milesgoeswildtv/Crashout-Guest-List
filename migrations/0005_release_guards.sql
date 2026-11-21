ALTER TABLE tournaments ADD COLUMN minimum_matches INTEGER NOT NULL DEFAULT 0 CHECK (minimum_matches BETWEEN 0 AND 50);
ALTER TABLE discord_fight_messages ADD COLUMN lease TEXT;
ALTER TABLE discord_fight_messages ADD COLUMN lease_until INTEGER NOT NULL DEFAULT 0;

CREATE TRIGGER tournament_credits_funded AFTER UPDATE OF state ON tournaments
WHEN OLD.state='draft' AND NEW.state='open' BEGIN
  INSERT INTO currency_transactions
    SELECT 'tournament-funding:'||NEW.id,NEW.owner,-sum(amount),'tournament_funding',NEW.id,
      CAST(unixepoch('subsec')*1000 AS INTEGER)
    FROM tournament_prizes WHERE tournament_id=NEW.id AND kind='credits' HAVING sum(amount)>0;
END;

CREATE TRIGGER tournament_credits_refunded AFTER UPDATE OF state ON tournaments
WHEN OLD.state NOT IN ('finished','cancelled') AND NEW.state='cancelled' BEGIN
  INSERT INTO currency_transactions
    SELECT 'tournament-refund:'||NEW.id,NEW.owner,-delta,'tournament_refund',NEW.id,NEW.finished_at
    FROM currency_transactions WHERE id='tournament-funding:'||NEW.id;
END;
