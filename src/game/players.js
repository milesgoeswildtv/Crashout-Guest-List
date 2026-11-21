import { character } from "./characters.js";

export async function register(db, user, display, legacyName, now = Date.now()) {
  const name = String(legacyName || display || user.username).trim().slice(0, 24) || user.username;
  await db.batch([
    db.prepare(`INSERT INTO fighters (discord_id,username,fighter_name) VALUES (?,?,?)
      ON CONFLICT(discord_id) DO UPDATE SET username=excluded.username`).bind(user.id, user.username, name),
    db.prepare(`INSERT INTO players (discord_id,display_name,avatar,updated_at) VALUES (?,?,?,?)
      ON CONFLICT(discord_id) DO UPDATE SET display_name=excluded.display_name,avatar=excluded.avatar,
        updated_at=excluded.updated_at WHERE players.updated_at<=excluded.updated_at`)
      .bind(user.id, display || user.global_name || user.username, user.avatar ?? null, now)
  ]);
}

export function getPlayer(db, id) {
  return db.prepare(`SELECT p.*,f.username,f.fighter_name,f.created_at FROM players p
    JOIN fighters f USING(discord_id) WHERE p.discord_id=?`).bind(id).first();
}

export function selectCharacter(db, user, id) {
  if (character(id)?.availability !== "free") return null;
  return db.prepare("UPDATE players SET character_id=? WHERE discord_id=? RETURNING character_id").bind(id, user).first();
}
