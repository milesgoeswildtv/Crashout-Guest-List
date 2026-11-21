export async function balance(db, id) {
  return await db.prepare("SELECT balance FROM currency_accounts WHERE player_id=?").bind(id).first("balance") ?? 0;
}

export function claimStarter(db, id, now = Date.now()) {
  return db.prepare(`INSERT INTO currency_transactions
    SELECT ?,discord_id,100,'starter','starter',? FROM players WHERE discord_id=? AND moderated=0
    ON CONFLICT(id) DO NOTHING RETURNING id`).bind(`starter:${id}`,now,id).first();
}

export function buy(db, id, item, request, now = Date.now()) {
  return db.prepare(`INSERT INTO purchases
    SELECT ?,p.discord_id,s.id,s.price,? FROM shop_items s JOIN players p ON p.discord_id=?
    LEFT JOIN currency_accounts a ON a.player_id=p.discord_id
    WHERE s.id=? AND s.active=1 AND p.moderated=0 AND coalesce(a.balance,0)>=s.price
    ON CONFLICT DO NOTHING RETURNING item_id`).bind(request,now,id,item).first();
}

export async function equip(db, id, item) {
  const commands = await db.batch([
    db.prepare(`UPDATE player_inventory SET equipped=0 WHERE player_id=? AND item_id IN
      (SELECT id FROM shop_items WHERE category=(SELECT category FROM shop_items WHERE id=?))
      AND EXISTS (SELECT 1 FROM player_inventory WHERE player_id=? AND item_id=?)`).bind(id,item,id,item),
    db.prepare("UPDATE player_inventory SET equipped=1 WHERE player_id=? AND item_id=?")
      .bind(id,item)
  ]);
  return commands[1].meta.changes === 1;
}

export async function shop(db) {
  return (await db.prepare("SELECT * FROM shop_items WHERE active=1 ORDER BY price,id LIMIT 25").all()).results;
}

export async function inventory(db, id) {
  return (await db.prepare(`SELECT s.*,i.equipped FROM player_inventory i JOIN shop_items s ON s.id=i.item_id
    WHERE i.player_id=? ORDER BY i.equipped DESC,i.acquired_at DESC LIMIT 25`).bind(id).all()).results;
}
