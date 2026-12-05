import { defaultRules, positions, resolveExchange, resolveTimeout } from "../engine/combat.js";
import { fighterFor, previewFighterId } from "./characters.js";
import { newProof, automatedPicks } from "./proof.js";
import { narrate } from "./narration.js";

export function fightById(db, id, guild) {
  return db.prepare("SELECT * FROM fights WHERE id=? AND guild_id=?").bind(id,guild).first();
}

export async function fightRounds(db, id) {
  return (await db.prepare("SELECT * FROM fight_rounds WHERE fight_id=? ORDER BY round").bind(id).all()).results;
}

export async function fightDraft({ id, guild, a, b, mode, ranked, theme, wager = 0, now = Date.now(), rules = defaultRules }) {
  if (!["manual", "automated"].includes(mode) || a.discord_id === b.discord_id ||
      !Number.isSafeInteger(wager) || wager < 0 || wager > 100000) throw new RangeError("Invalid matchup");
  const proof = mode === "automated" ? await newProof() : null;
  return {
    id,guild,a:a.discord_id,b:b.discord_id,mode,ranked:Number(ranked),theme,wager,now,
    characterA:fighterFor(a.character_id).id,characterB:fighterFor(b.character_id).id,
    skinA:a.frozen_skin ?? null,skinB:b.frozen_skin ?? null,rules,proof
  };
}

export function insertFight(db, f, state, condition, parameters) {
  return db.prepare(`INSERT INTO fights (id,guild_id,a,b,a_character,b_character,mode,ranked,theme,state,rules,
    hp_a,hp_b,deadline,created_at,commitment,secret_seed,wager,a_skin,b_skin)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,
      COALESCE(?,(SELECT skin_id FROM player_fighter_skins WHERE player_id=? AND fighter_id=?),'default'),
      COALESCE(?,(SELECT skin_id FROM player_fighter_skins WHERE player_id=? AND fighter_id=?),'default')
    WHERE ${condition} ON CONFLICT DO NOTHING RETURNING id`)
    .bind(f.id,f.guild,f.a,f.b,f.characterA,f.characterB,f.mode,f.ranked,f.theme,state,JSON.stringify(f.rules),
      f.rules.startingHealth,f.rules.startingHealth,f.now+(state === "pending" ? f.rules.challengeMs : f.rules.turnMs),
      f.now,f.proof?.commitment ?? null,f.proof?.seed ?? null,f.wager,
      f.skinA,f.a,f.characterA,f.skinB,f.b,f.characterB,...parameters);
}

export async function offerFight(db, options) {
  const draft = await fightDraft(options);
  // Expire stale callouts before applying the unique pending-pair constraint.
  await db.prepare(`UPDATE fights SET state='cancelled',reason='challenge_expired',finished_at=?
    WHERE guild_id=? AND state='pending' AND deadline<=? AND min(a,b)=min(?,?) AND max(a,b)=max(?,?)`)
    .bind(draft.now,draft.guild,draft.now,draft.a,draft.b,draft.a,draft.b).run();
  await insertFight(db,draft,"pending",`(SELECT count(*) FROM fights
    WHERE guild_id=? AND a=? AND created_at>? AND id NOT IN (SELECT fight_id FROM tournament_matches))<5`,
    [draft.guild,draft.a,draft.now-60_000]).first();
  return fightById(db,draft.id,draft.guild);
}

export async function answerFight(db, fight, player, accept, now = Date.now(), arcadeRules = false) {
  if (fight.b !== player || fight.state !== "pending" || fight.deadline <= now) return null;
  const rules = JSON.parse(fight.rules);
  const pairAllowed = arcadeRules ? `AND NOT EXISTS(SELECT 1 FROM mini_blocks x
    WHERE (x.owner=fights.a AND x.other=fights.b) OR (x.owner=fights.b AND x.other=fights.a))` : "";
  return db.prepare(`UPDATE fights SET state=?, deadline=?, reason=?, finished_at=?
    WHERE id=? AND b=? AND state='pending' AND deadline>? AND (?=0 OR (
      NOT EXISTS (SELECT 1 FROM players WHERE discord_id IN (a,b) AND moderated=1) ${pairAllowed}
      AND (?=0 OR 2=(SELECT count(*) FROM currency_accounts WHERE player_id IN (a,b) AND balance>=?))))
    RETURNING *`).bind(accept ? "active" : "declined",now+rules.turnMs,accept ? null : "declined",
      accept ? null : now,fight.id,player,now,Number(accept),fight.wager,fight.wager).first();
}

function roundStatement(db, fight, picks, result, line, now, rules) {
  return db.prepare(`INSERT INTO fight_rounds
    SELECT f.id,f.round,?,?,?,?,?,?,?,?,?,?,? FROM fights f
    WHERE f.id=? AND f.state='active' AND f.round=? AND (f.mode='automated' OR (f.pick_a=? AND f.pick_b=?))
    ON CONFLICT DO NOTHING RETURNING round`).bind(picks.a,picks.b,result.damage.a,result.damage.b,
    result.hp.a,result.hp.b,result.reason,result.winner ? fight[result.winner] : null,line,now,
    now+rules.turnMs,fight.id,fight.round,picks.a,picks.b);
}

export async function resolveLocked(db, fight, now = Date.now()) {
  if (fight.state !== "active" || fight.mode !== "manual" || !fight.pick_a || !fight.pick_b) return fight;
  const rules = JSON.parse(fight.rules);
  const previous = await db.prepare("SELECT narration FROM fight_rounds WHERE fight_id=? AND round=?")
    .bind(fight.id,fight.round-1).first("narration");
  const picks = { a:fight.pick_a,b:fight.pick_b };
  const result = resolveExchange({a:fight.hp_a,b:fight.hp_b},picks,fight.round,rules);
  await roundStatement(db,fight,picks,result,narrate(fight,picks,result,previous ?? ""),now,rules).first();
  return fightById(db,fight.id,fight.guild_id);
}

export async function lockMove(db, fight, player, round, move, now = Date.now()) {
  if (!positions.includes(move) || fight.mode !== "manual" || ![fight.a,fight.b].includes(player)) return null;
  const slot = player === fight.a ? "a" : "b";
  const locked = await db.prepare(`UPDATE fights SET pick_${slot}=? WHERE id=? AND round=? AND state='active'
    AND deadline>? AND pick_${slot} IS NULL RETURNING *`).bind(move,fight.id,round,now).first();
  if (!locked) return null;
  return resolveLocked(db,locked,now);
}

export async function runAutomated(db, fight, player, now = Date.now()) {
  if (fight.mode !== "automated" || fight.state !== "active" || ![fight.a,fight.b].includes(player)) return null;
  const rules = JSON.parse(fight.rules);
  const statements = [];
  let previous = "";
  let hp = { a:fight.hp_a,b:fight.hp_b };
  for (let round = fight.round; round <= rules.maxRounds; round++) {
    const exchange = { ...fight, round };
    const picks = await automatedPicks(fight,round);
    const result = resolveExchange(hp,picks,round,rules);
    previous = narrate(exchange,picks,result,previous);
    statements.push(roundStatement(db,exchange,picks,result,previous,now,rules));
    hp = result.hp;
    if (result.reason) break;
  }
  if (statements.length) await db.batch(statements);
  return fightById(db,fight.id,fight.guild_id);
}

export async function expireFight(db, fight, now = Date.now()) {
  if (!["active","pending"].includes(fight.state) || fight.deadline > now) return fight;
  const rules = JSON.parse(fight.rules);
  if (fight.state === "active" && fight.mode === "manual" && fight.pick_a && fight.pick_b) return resolveLocked(db,fight,now);
  const result = fight.state === "pending"
    ? {reason:"challenge_expired",winner:null}
    : fight.mode === "automated" ? {reason:"automation_expired",winner:null} : resolveTimeout(fight,rules);
  await db.prepare(`UPDATE fights SET state=?,reason=?,winner=?,finished_at=?,pick_a=NULL,pick_b=NULL
    WHERE id=? AND state=? AND round=? AND deadline<=? AND pick_a IS ? AND pick_b IS ?`)
    .bind(fight.state === "pending" || fight.mode === "automated" ? "cancelled" : "finished",
      result.reason,result.winner,now,fight.id,fight.state,fight.round,now,fight.pick_a,fight.pick_b).run();
  return fightById(db,fight.id,fight.guild_id);
}

export function cancelFight(db, id, guild, now = Date.now()) {
  return db.prepare(`UPDATE fights SET state='cancelled',reason='admin_cancelled',finished_at=?,pick_a=NULL,pick_b=NULL
    WHERE id=? AND guild_id=? AND state IN ('pending','active') RETURNING id`).bind(now,id,guild).first();
}

export async function expireDue(db, now = Date.now()) {
  const {results} = await db.prepare(`SELECT * FROM fights WHERE
    (state IN ('pending','active') AND deadline<=?) OR (state='active' AND pick_a IS NOT NULL AND pick_b IS NOT NULL)
    ORDER BY deadline LIMIT 40`).bind(now).all();
  for (const fight of results) {
    if (fight.pick_a && fight.pick_b) await resolveLocked(db,fight,now);
    else await expireFight(db,fight,now);
  }
}

export async function joinQueue(db,{id,guild,player,mode,theme,arcadeRules = false,generationTwo = false,now = Date.now()}) {
  const prior = await fightById(db,id,guild);
  if (prior) return prior;
  const ticket = db.prepare(`INSERT INTO quick_queue SELECT ?,discord_id,?,? FROM players WHERE discord_id=? AND moderated=0
    ON CONFLICT(guild_id,player_id) DO UPDATE SET mode=excluded.mode,expires_at=excluded.expires_at`)
    .bind(guild,mode,now+defaultRules.challengeMs,player.discord_id);
  const blocked = `NOT EXISTS(SELECT 1 FROM mini_blocks x
    WHERE (x.owner=? AND x.other=q.player_id) OR (x.other=? AND x.owner=q.player_id))`;
  let entrant=player;
  if (arcadeRules) {
    const id=fighterFor(player.character_id).id;
    const [,choice]=await db.batch([ticket,db.prepare(`INSERT INTO mini_queue_choices(player_id,fighter_id,skin_id)
      VALUES (?,?,COALESCE((SELECT skin_id FROM player_fighter_skins WHERE player_id=? AND fighter_id=?),'default'))
      ON CONFLICT(player_id) DO UPDATE SET fighter_id=excluded.fighter_id,skin_id=excluded.skin_id RETURNING skin_id`)
      .bind(player.discord_id,id,player.discord_id,id)]);
    entrant={...player,frozen_skin:choice.results[0].skin_id};
  }
  else await ticket.run();
  const candidate = await db.prepare(`SELECT p.*${arcadeRules ? ", c.fighter_id AS queued_character, c.skin_id AS frozen_skin" : ""}
    FROM quick_queue q JOIN players p ON p.discord_id=q.player_id
    ${arcadeRules ? "JOIN mini_queue_choices c ON c.player_id=q.player_id" : ""}
    WHERE q.guild_id=? AND q.mode=? AND q.expires_at>? AND q.player_id<>? AND p.moderated=0
    ${arcadeRules ? "AND "+blocked : ""}
    ORDER BY q.expires_at,q.player_id LIMIT 1`).bind(guild,mode,now,player.discord_id,
      ...(arcadeRules ? [player.discord_id,player.discord_id] : [])).first();
  if (!candidate) return null;
  const challenger = arcadeRules ? {...candidate,character_id:candidate.queued_character} : candidate;
  if (generationTwo && !arcadeRules) {
    challenger.character_id=previewFighterId(challenger.character_id);
    entrant={...entrant,character_id:previewFighterId(entrant.character_id)};
  }
  const draft = await fightDraft({id,guild,a:challenger,b:entrant,mode,ranked:false,theme,now});
  const pairAllowed = arcadeRules ? `AND NOT EXISTS(SELECT 1 FROM mini_blocks x WHERE
    (x.owner=? AND x.other=?) OR (x.other=? AND x.owner=?))
    AND 2=(SELECT count(*) FROM mini_queue_choices WHERE (player_id,fighter_id,skin_id) IN ((?,?,?),(?,?,?)))` : "";
  const appearances=arcadeRules ? [draft.a,draft.b,draft.a,draft.b,
    draft.a,draft.characterA,draft.skinA,draft.b,draft.characterB,draft.skinB] : [];
  await db.batch([
    insertFight(db,draft,"active",
      `2=(SELECT count(*) FROM quick_queue WHERE guild_id=? AND mode=? AND expires_at>? AND player_id IN (?,?)) ${pairAllowed}`,
      [guild,mode,now,draft.a,draft.b,...appearances]),
    db.prepare(`DELETE FROM quick_queue WHERE guild_id=? AND player_id IN (?,?) AND changes()=1`).bind(guild,draft.a,draft.b)
  ]);
  return fightById(db,id,guild);
}

export function concedeFight(db,id,guild,player,now = Date.now()) {
  return db.prepare(`UPDATE fights SET state='finished',reason='forfeit',winner=CASE a WHEN ? THEN b ELSE a END,
    pick_a=NULL,pick_b=NULL,finished_at=? WHERE id=? AND guild_id=? AND state='active' AND mode='manual'
    AND ? IN (a,b) AND (pick_a IS NULL OR pick_b IS NULL) RETURNING *`).bind(player,now,id,guild,player).first();
}

export async function acceptLegacyFight(db,original,a,b,now = Date.now()) {
  const draft = await fightDraft({id:original.id,guild:original.guild_id,a,b,mode:"automated",
    ranked:true,theme:original.theme,now});
  await db.batch([
    insertFight(db,draft,"pending","EXISTS (SELECT 1 FROM challenges WHERE id=? AND status='pending')",[original.id]),
    db.prepare(`UPDATE challenges SET status='accepted' WHERE id=? AND status='pending'
      AND EXISTS (SELECT 1 FROM fights WHERE id=? AND state='pending')`).bind(original.id,original.id),
    db.prepare(`UPDATE fights SET state='active',deadline=? WHERE id=? AND state='pending'
      AND EXISTS (SELECT 1 FROM challenges WHERE id=? AND status='accepted')`).bind(now+draft.rules.turnMs,original.id,original.id)
  ]);
  return fightById(db,original.id,original.guild_id);
}
