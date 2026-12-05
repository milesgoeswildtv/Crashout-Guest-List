import { character, selectable } from "./characters.js";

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

export function selectCharacter(db, user, id, preview = false) {
  if (!selectable(character(id),preview)) return null;
  return db.prepare("UPDATE players SET character_id=? WHERE discord_id=? RETURNING character_id").bind(id, user).first();
}

export async function playerSkins(db,id) {
  const {results} = await db.prepare("SELECT fighter_id,skin_id FROM player_fighter_skins WHERE player_id=?").bind(id).all();
  return Object.fromEntries(results.map(row=>[row.fighter_id,row.skin_id]));
}

export function equipSkin(db,user,id,skin,preview) {
  const fighter=character(id);
  if (!selectable(fighter,preview) || typeof skin!=="string" || !Object.hasOwn(fighter.skins,skin)) return null;
  return db.prepare(`INSERT INTO player_fighter_skins (player_id,fighter_id,skin_id) VALUES (?,?,?)
    ON CONFLICT(player_id,fighter_id) DO UPDATE SET skin_id=excluded.skin_id RETURNING skin_id`)
    .bind(user,id,skin).first();
}
