import { familyFor } from "../game/armory.js";
import { rosterFor, character, fighterFor, roster, selectable, skinFor } from "../game/characters.js";
import { getPlayer, register } from "../game/players.js";
import { defaultRules, positions } from "../engine/combat.js";
import { answerFight, expireFight, fightById, fightDraft, fightRounds, insertFight,
  joinQueue, lockMove, resolveLocked, runAutomated, concedeFight } from "../game/fights.js";
import { automatedPicks, commitment, newProof, verifyProof } from "../game/proof.js";
import { syncFightEvent } from "../game/tournaments.js";
import { ApiError, digest } from "./auth.js";

export const arena = "guest-list:arcade";
export const validMode = mode => ["manual","automated"].includes(mode);
const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
const theme = "underground";
export const terminal = fight => !["pending","active"].includes(fight.state);

export function newCode() {
  return Array.from(crypto.getRandomValues(new Uint8Array(14)),n=>alphabet[n&31]).join("");
}

export function inviteCode(code) {
  if (typeof code!=="string" || code.length>32) return "";
  return code.toUpperCase().replace(/[\s-]/g,"");
}

export async function requestId(player,key,action) {
  if (!/^[a-zA-Z0-9-]{16,80}$/.test(key ?? "")) throw new ApiError(400,"request_key","Retry this operation from the game screen.");
  return (await digest(JSON.stringify([action,player,key]))).slice(0,32);
}

const looks = f => Object.fromEntries(Object.entries(f.skins).map(([id,skin])=>[id,{
  label:skin.label,portrait:skin.portrait ?? null,fullBody:skin.fullBody ?? null,
  animation:skin.animations ?? null,mirrorSafe:skin.mirrorSafe===true
}]));

export const catalog = (preview = false) => (preview ? [...rosterFor(true),...roster] : roster).map(f=>({
  id:f.id,name:f.displayName,family:familyFor(f.id),weapon:familyFor(f.id)?.display_name ?? f.weapon ?? null,biography:f.biography,
  selectable:selectable(f,preview),skins:looks(f),
  portrait:f.assets.portrait ?? null,fullBody:f.assets.fullBody ?? null,
  animation:f.assets.animations ?? null,mirrorSafe:f.assets.mirrorSafe===true,
  moves:positions.map(category=>({
    category,name:f.moves[category].name,description:f.moves[category].description
  }))
}));

function choose(id,fallback,preview) {
  const fighter=character(id || fallback);
  if (selectable(fighter,preview)) return fighter.id;
  const first=rosterFor(preview)[0];
  if (id || !first) throw new ApiError(400,"invalid_fighter","Choose an available fighter.");
  return first.id;
}

const unblocked = `NOT EXISTS(SELECT 1 FROM mini_blocks x
  WHERE (x.owner=? AND x.other=?) OR (x.owner=? AND x.other=?))`;
const identities = (a,b) => [a,b,b,a];

export async function eligible(db,a,b) {
  if (a===b || !b || b.startsWith("bot:")) return false;
  return Boolean(await db.prepare(`SELECT p.discord_id FROM players p
    WHERE p.discord_id=? AND p.moderated=0 AND
    EXISTS (SELECT 1 FROM mini_identities i WHERE i.player_id=p.discord_id) AND ${unblocked}`)
    .bind(b,...identities(a,b)).first());
}

export async function publicPlayers(db,player,query) {
  if (typeof query!=="string" || query.trim().length<2) return [];
  const q = query.trim().slice(0,72).replace(/[\\%_]/g,"\\$&");
  return (await db.prepare(`SELECT p.discord_id AS id,p.display_name AS name FROM players p
    LEFT JOIN mini_privacy privacy ON privacy.player_id=p.discord_id
    WHERE p.moderated=0 AND p.discord_id<>?
    AND EXISTS(SELECT 1 FROM mini_identities i WHERE i.player_id=p.discord_id)
    AND (p.discord_id=? OR (coalesce(privacy.discoverable,1)=1 AND p.display_name LIKE ? ESCAPE '\\'))
    AND NOT EXISTS(SELECT 1 FROM mini_blocks x
      WHERE (x.owner=? AND x.other=p.discord_id) OR (x.other=? AND x.owner=p.discord_id))
    ORDER BY p.display_name LIMIT 12`).bind(player,query.trim(),`%${q}%`,player,player).all()).results;
}

export async function createMatch(db,player,body,preview = false) {
  if (!validMode(body.mode)) throw new ApiError(400,"invalid_mode","Choose Manual or Automatic.");
  if (body.wager) throw new ApiError(403,"wager_disabled","Credit wagers are disabled in this arcade.");
  const a = {...player,character_id:choose(body.fighter,player.character_id,preview)};
  const id = await requestId(player.discord_id,body.key,"match");
  if (body.kind==="bot") return createPractice(db,id,a,body,preview);
  if (body.kind==="open") {
    await db.prepare(`INSERT INTO mini_invites (id,code,owner,fighter,mode,public,expires_at,skin_id)
      VALUES (?,?,?,?,?,?,?,COALESCE((SELECT skin_id FROM player_fighter_skins WHERE player_id=? AND fighter_id=?),'default'))
      ON CONFLICT(id) DO NOTHING`)
      .bind(id,newCode(),a.discord_id,a.character_id,body.mode,Number(body.public===true),Date.now()+defaultRules.challengeMs,
        a.discord_id,a.character_id).run();
    return {invite:await ownedInvite(db,id,a.discord_id)};
  }
  if (body.kind==="queue") {
    const previous = await fightById(db,id,arena);
    if (previous) return {fight:previous.id};
    const accepted = await db.prepare("INSERT INTO mini_queue_requests VALUES (?,?) ON CONFLICT DO NOTHING RETURNING id")
      .bind(id,Date.now()+defaultRules.challengeMs).first();
    if (!accepted) {
      const ticket = await db.prepare("SELECT mode FROM quick_queue WHERE guild_id=? AND player_id=? AND expires_at>?")
        .bind(arena,a.discord_id,Date.now()).first();
      if (ticket) return {queued:true};
      throw new ApiError(409,"queue_submitted","This queue request was already submitted. Check Active matches.");
    }
    try {
      const match = await joinQueue(db,{id,guild:arena,player:a,mode:body.mode,theme,arcadeRules:true});
      return match ? {fight:match.id} : {queued:true};
    } catch (error) {
      await db.prepare("DELETE FROM mini_queue_requests WHERE id=?").bind(id).run();
      throw error;
    }
  }
  if (body.kind!=="target" || typeof body.opponent!=="string" || !await eligible(db,a.discord_id,body.opponent)) {
    throw new ApiError(404,"opponent_unavailable","That opponent is unavailable. Pick another fighter.");
  }
  const opponent=await getPlayer(db,body.opponent);
  const b={...opponent,character_id:choose(null,opponent.character_id,preview)};
  const prior = await fightById(db,id,arena);
  if (prior) return {fight:id};
  // Guard privacy and eligibility again under the write, including races with blocking.
  const draft = await fightDraft({id,guild:arena,a,b,mode:body.mode,ranked:true,theme});
  const added = await db.batch([
    db.prepare(`UPDATE fights SET state='cancelled',reason='challenge_expired',finished_at=?
      WHERE guild_id=? AND state='pending' AND deadline<=? AND min(a,b)=min(?,?) AND max(a,b)=max(?,?)`)
      .bind(draft.now,arena,draft.now,a.discord_id,b.discord_id,a.discord_id,b.discord_id),
    insertFight(db,draft,"pending",`${unblocked} AND NOT EXISTS(SELECT 1 FROM players WHERE discord_id IN (?,?) AND moderated=1)`,
      [...identities(a.discord_id,b.discord_id),a.discord_id,b.discord_id]),
    db.prepare("INSERT INTO mini_fights(fight_id,public) SELECT id,? FROM fights WHERE id=? ON CONFLICT DO NOTHING")
      .bind(Number(body.public===true),id)
  ]);
  if (!added[1].results?.length && !await fightById(db,id,arena)) throw new ApiError(409,"challenge_pending","This pairing has an open challenge or is unavailable.");
  return {fight:id};
}

async function createPractice(db,id,a,body,preview) {
  const prior = await fightById(db,id,arena);
  if (prior) return {fight:id};
  const activeRoster=rosterFor(preview);
  const randomIndex = crypto.getRandomValues(new Uint32Array(1))[0]%activeRoster.length;
  const fighter = choose(body.bot==="random" || !body.bot ? activeRoster[randomIndex].id : body.bot,null,preview);
  const b = {discord_id:`bot:${fighter}`,character_id:fighter};
  await register(db,{id:b.discord_id,username:"Arcade bot"},fighterFor(fighter).displayName);
  const draft = await fightDraft({id,guild:arena,a,b,mode:body.mode,theme,ranked:false});
  const seed = body.mode==="manual" ? (await newProof()).seed : null;
  await db.batch([
    insertFight(db,draft,"active","1",[]),
    db.prepare("INSERT INTO mini_fights(fight_id,public,practice_seed) SELECT id,0,? FROM fights WHERE id=? ON CONFLICT DO NOTHING")
      .bind(seed,id)
  ]);
  return {fight:id};
}

function inviteView(row,owner=false) {
  return {id:row.id,code:owner ? row.code : undefined,name:row.display_name ?? undefined,
    fighter:row.fighter,skin:row.skin_id,mode:row.mode,expires:row.expires_at,state:row.state,public:Boolean(row.public)};
}

export async function ownedInvite(db,id,player) {
  const row = await db.prepare("SELECT * FROM mini_invites WHERE id=? AND owner=?").bind(id,player).first();
  return row ? inviteView(row,true) : null;
}

async function lookup(db,code,player) {
  const normal = inviteCode(code);
  const row = await db.prepare(`SELECT i.*,p.display_name FROM mini_invites i JOIN players p ON p.discord_id=i.owner
    WHERE i.code=? AND i.expires_at>?`).bind(normal,Date.now()).first();
  if (!row || row.owner===player || !await eligible(db,player,row.owner) ||
      row.state!=="open" && row.claimed_by!==player) {
    throw new ApiError(404,"invite_unavailable","This code is expired, claimed, or unavailable.");
  }
  return row;
}

export async function previewInvite(db,code,player) {
  return inviteView(await lookup(db,code,player));
}

export async function claimInvite(db,code,player,preview = false) {
  const b={...player,character_id:choose(null,player.character_id,preview)};
  const row = await lookup(db,code,b.discord_id);
  if (row.claimed_by===b.discord_id) return {fight:row.id};
  const a = {...await getPlayer(db,row.owner),character_id:row.fighter,frozen_skin:row.skin_id};
  const draft = await fightDraft({id:row.id,guild:arena,a,b,mode:row.mode,ranked:true,theme});
  await db.batch([
    insertFight(db,draft,"active",`EXISTS(SELECT 1 FROM mini_invites WHERE id=? AND state='open' AND expires_at>?)
      AND ${unblocked} AND NOT EXISTS(SELECT 1 FROM players WHERE discord_id IN (?,?) AND moderated=1)`,
      [row.id,draft.now,...identities(a.discord_id,b.discord_id),a.discord_id,b.discord_id]),
    db.prepare(`UPDATE mini_invites SET state='claimed',claimed_by=? WHERE id=? AND state='open'
      AND EXISTS(SELECT 1 FROM fights WHERE id=? AND b=?)`).bind(b.discord_id,row.id,row.id,b.discord_id),
    db.prepare("INSERT INTO mini_fights(fight_id,public) SELECT id,? FROM fights WHERE id=? ON CONFLICT DO NOTHING")
      .bind(row.public,row.id)
  ]);
  const fight = await fightById(db,row.id,arena);
  if (fight?.b!==b.discord_id) throw new ApiError(404,"invite_unavailable","This code is expired, claimed, or unavailable.");
  return {fight:row.id};
}

export async function accessibleFight(db,id,player,write=false) {
  const fight = await fightById(db,id,arena);
  const member = fight && [fight.a,fight.b].includes(player);
  if (!fight || !member && (write || !await db.prepare(`SELECT f.fight_id FROM mini_fights f
    WHERE f.fight_id=? AND f.public=1 AND ${unblocked} AND ${unblocked}
    UNION ALL SELECT m.fight_id FROM tournament_matches m JOIN tournament_brackets b ON b.id=m.bracket_id
    JOIN mini_tournaments t ON t.event_id=b.tournament_id
    WHERE m.fight_id=? AND t.public=1 AND ${unblocked} AND ${unblocked} LIMIT 1`)
    .bind(id,...identities(player,fight.a),...identities(player,fight.b),id,...identities(player,fight.a),...identities(player,fight.b)).first())) {
    throw new ApiError(404,"fight_unavailable","This fight is unavailable.");
  }
  return fight;
}

async function finishPractice(db,fight,player) {
  if (fight?.mode!=="manual" || fight.state!=="active" || !fight.b.startsWith("bot:") || fight.a!==player || !fight.pick_a) return fight;
  const seed = await db.prepare("SELECT practice_seed FROM mini_fights WHERE fight_id=?").bind(fight.id).first("practice_seed");
  if (!seed) return fight;
  const {b} = await automatedPicks({...fight,secret_seed:seed},fight.round);
  return await lockMove(db,fight,fight.b,fight.round,b) ?? await fightById(db,fight.id,arena);
}

export async function snapshot(db,fight,player) {
  fight = await expireFight(db,fight);
  fight = await finishPractice(db,fight,player);
  if (fight.mode==="manual" && fight.pick_a && fight.pick_b) fight = await resolveLocked(db,fight);
  if (terminal(fight)) await syncFightEvent(db,fight.id);
  const practice = fight.b.startsWith("bot:");
  const [rounds,a,b] = await Promise.all([fightRounds(db,fight.id),getPlayer(db,fight.a),getPlayer(db,fight.b)]);
  const seed = practice && fight.mode==="manual"
    ? await db.prepare("SELECT practice_seed FROM mini_fights WHERE fight_id=?").bind(fight.id).first("practice_seed") : null;
  return {
    id:fight.id,state:fight.state,mode:fight.mode,viewer:fight.a===player ? "a" : fight.b===player ? "b" : null,
    a:{id:fight.a,name:a?.display_name ?? "Fighter",character:fight.a_character,skin:skinFor(fighterFor(fight.a_character),fight.a_skin),hp:fight.hp_a},
    b:{id:fight.b,name:practice ? "Arcade bot" : b?.display_name ?? "Fighter",character:fight.b_character,skin:skinFor(fighterFor(fight.b_character),fight.b_skin),hp:fight.hp_b},
    round:fight.round,deadline:fight.deadline,startingHealth:JSON.parse(fight.rules).startingHealth,
    ownPick:fight.a===player ? fight.pick_a : fight.b===player ? fight.pick_b : null,
    winner:fight.winner,reason:fight.reason,practice,rounds,
    commitment:fight.commitment ?? (seed ? await commitment(seed) : null)
  };
}

export async function fightAction(db,fight,player,body) {
  if (body.action==="answer") {
    if (fight.b!==player || !await eligible(db,player,fight.a)) throw new ApiError(403,"challenge_unavailable","You can’t accept this challenge.");
    if (fight.state==="pending" && !await answerFight(db,fight,player,body.accept===true,Date.now(),true)) {
      throw new ApiError(409,"challenge_expired","The challenge is no longer available.");
    }
  } else if (body.action==="lock") {
    if (!positions.includes(body.move) || !Number.isInteger(body.round)) throw new ApiError(400,"invalid_move","Choose HIGH, MED or LOW.");
    await lockMove(db,fight,player,body.round,body.move);
  } else if (body.action==="run") {
    if (fight.deadline>Date.now()) await runAutomated(db,fight,player);
  } else if (body.action==="cancel") {
    if (fight.a!==player) throw new ApiError(403,"not_creator","Only the challenger can cancel.");
    await db.prepare("UPDATE fights SET state='cancelled',reason='creator_cancelled',finished_at=? WHERE id=? AND state='pending'")
      .bind(Date.now(),fight.id).run();
  } else if (body.action==="forfeit") {
    await concedeFight(db,fight.id,arena,player);
  } else {
    throw new ApiError(400,"invalid_action","Choose an action from the arena.");
  }
  return snapshot(db,await fightById(db,fight.id,arena),player);
}

export async function proofFor(db,fight) {
  if (!terminal(fight) || fight.mode!=="automated") throw new ApiError(409,"proof_pending","The proof is available after the automatic fight finishes.");
  const rounds = await fightRounds(db,fight.id);
  return {verified:await verifyProof(fight,rounds),id:fight.id,commitment:fight.commitment,
    secret_seed:fight.secret_seed,a:fight.a,b:fight.b,state:fight.state,reason:fight.reason,winner:fight.winner,
    hp_a:fight.hp_a,hp_b:fight.hp_b,round:fight.round,rules:JSON.parse(fight.rules),
    exchanges:rounds.map(r=>[r.round,r.pick_a,r.pick_b,r.damage_a,r.damage_b,r.hp_a,r.hp_b,r.result,r.winner])};
}
