import { audit } from "./admin.js";
import { themeKeys } from "../themes/index.js";
import { defaultRules } from "../engine/combat.js";
import { fightById, fightDraft, insertFight, runAutomated } from "./fights.js";

const day = 86_400_000;

export function seedOrder(size) {
  let order = [1,2];
  while (order.length < size) {
    const sum = order.length * 2 + 1;
    order = order.flatMap(seed => [seed,sum-seed]);
  }
  return order;
}

export function splitPrize(total, percentages) {
  if (!Number.isInteger(total) || total < 1 || total > 1000000 ||
      !percentages.length || percentages.some(n => !Number.isInteger(n) || n < 1) ||
      percentages.reduce((a,b) => a+b,0) !== 100) throw new RangeError("Percentages must add to 100");
  const amounts = percentages.map(n => Math.floor(total*n/100));
  const order = percentages.map((n,i) => ({i,remainder:total*n%100})).sort((a,b) => b.remainder-a.remainder || a.i-b.i);
  const remaining = total - amounts.reduce((a,b) => a+b,0);
  for (const {i} of order.slice(0,remaining)) amounts[i]++;
  return amounts;
}

export const eventById = (db,guild,id) => db.prepare("SELECT * FROM tournaments WHERE guild_id=? AND id=?").bind(guild,id).first();
export async function listEvents(db,guild) {
  return (await db.prepare("SELECT * FROM tournaments WHERE guild_id=? AND state<>'draft' ORDER BY created_at DESC LIMIT 20")
    .bind(guild).all()).results;
}

export async function createEvent(db,options) {
  const {id,guild,owner,name,description,sponsor,artwork,mode,capacity,hours,third,theme = "underground",hybrid = false,now = Date.now()} = options;
  if (!name || !sponsor || !description || !themeKeys.includes(theme) || !["manual","automated"].includes(mode)
      || !Number.isInteger(capacity) || capacity<2 || capacity>32 || (third && capacity<4)
      || !Number.isInteger(hours) || hours<1 || hours>168) throw new RangeError("Invalid giveaway configuration");
  if (artwork && new URL(artwork).protocol !== "https:") throw new RangeError("Sponsor artwork must use HTTPS");
  await db.batch([
    db.prepare(`INSERT INTO tournaments (id,guild_id,owner,name,description,sponsor,artwork,mode,capacity,entry_ends,
      third_place,state,rules,created_at,theme) VALUES (?,?,?,?,?,?,?,?,?,?,?,'draft',?,?,?) ON CONFLICT(id) DO NOTHING`)
      .bind(id,guild,owner,name,description,sponsor,artwork ?? null,mode,capacity,now+hours*3_600_000,
        Number(third),JSON.stringify({...defaultRules,turnMs:day,...(hybrid ? {hybrid:true} : {})}),now,theme),
    audit(db,guild,owner,"giveaway.create",{id},`create:${id}`,now)
  ]);
  return eventById(db,guild,id);
}

export async function enterEvent(db,event,id,now = Date.now()) {
  return db.prepare(`INSERT INTO tournament_entries
    SELECT t.id,p.discord_id,? FROM tournaments t JOIN players p ON p.discord_id=? AND p.moderated=0
    WHERE t.id=? AND t.state='open' AND t.entry_ends>?
    AND (SELECT count(*) FROM tournament_entries WHERE tournament_id=t.id)<t.capacity
    AND (t.minimum_matches=0 OR (SELECT count(*) FROM ranked_results WHERE guild_id=t.guild_id
      AND (a=p.discord_id OR b=p.discord_id))>=t.minimum_matches)
    ON CONFLICT DO NOTHING RETURNING player_id`).bind(now,id,event.id,now).first();
}

export async function changeEventState(db,event,actor,action,request,now = Date.now()) {
  const transitions = { open:["draft","open"], close:["open","closed"] };
  const [from,to] = transitions[action];
  const results = await db.batch([
    db.prepare(`UPDATE tournaments SET state=? WHERE id=? AND state=? AND (?='closed' OR (
       entry_ends>? AND coalesce((SELECT balance FROM currency_accounts WHERE player_id=tournaments.owner),0)
       >=coalesce((SELECT sum(amount) FROM tournament_prizes WHERE tournament_id=tournaments.id AND kind='credits'),0)
      ))`)
      .bind(to,event.id,from,to,now),
    db.prepare(`INSERT INTO administrative_audit_logs SELECT ?,?,?,?,?,? WHERE changes()=1
      ON CONFLICT(id) DO NOTHING`).bind(request,event.guild_id,actor,`giveaway.${action}`,JSON.stringify({id:event.id}),now)
  ]);
  return results[0].meta.changes === 1;
}

export async function setPrizes(db,event,actor,prizes,request,now = Date.now()) {
  if (event.state !== "draft") return false;
  const max = event.third_place ? 3 : 2;
  if (!prizes.length || prizes.length>max || prizes.some(prize=>!prize.label)) return false;
  const statements = [db.prepare(`DELETE FROM tournament_prizes WHERE tournament_id=? AND
    EXISTS (SELECT 1 FROM tournaments WHERE id=? AND state='draft')`).bind(event.id,event.id)];
  for (const [i,{kind,label,amount}] of prizes.entries()) {
    statements.push(db.prepare(`INSERT INTO tournament_prizes SELECT id,?,?,?,? FROM tournaments WHERE id=? AND state='draft'`)
      .bind(i+1,kind,label,amount,event.id));
  }
  statements.push(db.prepare(`INSERT INTO administrative_audit_logs SELECT ?,?,?,?,?,? WHERE changes()=1
    ON CONFLICT(id) DO NOTHING`).bind(request,event.guild_id,actor,"giveaway.prizes",JSON.stringify({id:event.id,prizes}),now));
  const results = await db.batch(statements);
  return results.at(-2).meta.changes === 1;
}

export async function startEvent(db,event,actor,request,now = Date.now()) {
  if (event.state !== "closed") return false;
  const {results} = await db.prepare(`SELECT e.player_id FROM tournament_entries e
    JOIN players p ON p.discord_id=e.player_id WHERE e.tournament_id=? AND p.moderated=0 ORDER BY e.joined_at,e.player_id`)
    .bind(event.id).all();
  if (results.length < (event.third_place ? 4 : 2)) return false;
  const size = 2 ** Math.ceil(Math.log2(results.length));
  const seed = seedOrder(size).map(number => results[number-1]?.player_id ?? null);
  const rounds = Math.log2(size);
  const nodeId = (round,position) => `${event.id}-${round}-${position}`;
  const statements = [db.prepare(`UPDATE tournaments SET state='active',started_at=? WHERE id=? AND state='closed'`).bind(now,event.id)];
  for (let round=1; round<=rounds; round++) {
    for (let position=0; position<size/2**round; position++) {
      const first = round===1;
      const a = first ? seed[position*2] : null;
      const b = first ? seed[position*2+1] : null;
      const bye = first && (!a || !b);
      statements.push(db.prepare(`INSERT INTO tournament_brackets
        (id,tournament_id,round,position,parent_a,parent_b,player_a,player_b,winner,state)
        SELECT ?,id,?,?,?,?,?,?,?,? FROM tournaments WHERE id=? AND state='active'
        ON CONFLICT DO NOTHING`).bind(nodeId(round,position),round,position,first ? null : nodeId(round-1,position*2),
          first ? null : nodeId(round-1,position*2+1),a,b,bye ? a ?? b : null,
          first ? (bye ? "finished" : "ready") : "waiting",event.id));
    }
  }
  if (event.third_place) {
    statements.push(db.prepare(`INSERT INTO tournament_brackets
      (id,tournament_id,round,position,parent_a,parent_b,state)
      SELECT ?,id,?,1,?,?,'waiting' FROM tournaments WHERE id=? AND state='active' ON CONFLICT DO NOTHING`)
      .bind(nodeId(rounds,1),rounds,nodeId(rounds-1,0),nodeId(rounds-1,1),event.id));
  }
  statements.push(db.prepare(`INSERT INTO administrative_audit_logs SELECT ?,?,?,?,?,?
    WHERE EXISTS(SELECT 1 FROM tournaments WHERE id=? AND state='active' AND started_at=?)
    ON CONFLICT DO NOTHING`).bind(request,event.guild_id,actor,"giveaway.start",JSON.stringify({id:event.id}),now,event.id,now));
  if (JSON.parse(event.rules).hybrid) statements.push(db.prepare(`INSERT INTO mini_tournament_round_modes
    SELECT id,CASE WHEN round>=? THEN 'manual' ELSE 'automated' END FROM tournament_brackets WHERE tournament_id=?
    ON CONFLICT DO NOTHING`).bind(rounds-1,event.id));
  const batch = await db.batch(statements);
  return batch[0].meta.changes === 1;
}

export async function bracket(db,id) {
  return (await db.prepare(`SELECT b.*,f.reason,f.state AS fight_state,
    a.character_id AS character_a,opponent.character_id AS character_b FROM tournament_brackets b
    LEFT JOIN players a ON a.discord_id=b.player_a LEFT JOIN players opponent ON opponent.discord_id=b.player_b
    LEFT JOIN fights f ON f.id=b.fight_id WHERE b.tournament_id=? ORDER BY b.round,b.position`).bind(id).all()).results;
}

export async function syncEvent(db,event,now = Date.now()) {
  if (event.state !== "active") return;
  await db.batch([
    db.prepare(`UPDATE tournament_brackets AS b SET state='finished',
      winner=(SELECT winner FROM fights WHERE id=b.fight_id),
      loser=(SELECT CASE WHEN winner=a THEN b ELSE a END FROM fights WHERE id=b.fight_id)
      WHERE b.tournament_id=? AND b.state='active'
      AND EXISTS(SELECT 1 FROM fights WHERE id=b.fight_id AND state='finished' AND winner IS NOT NULL)`).bind(event.id),
    db.prepare(`UPDATE tournament_brackets AS n SET state='ready',
      player_a=(SELECT CASE WHEN n.position=1 AND n.round=(SELECT max(round) FROM tournament_brackets WHERE tournament_id=n.tournament_id)
        THEN loser ELSE winner END FROM tournament_brackets WHERE id=n.parent_a),
      player_b=(SELECT CASE WHEN n.position=1 AND n.round=(SELECT max(round) FROM tournament_brackets WHERE tournament_id=n.tournament_id)
        THEN loser ELSE winner END FROM tournament_brackets WHERE id=n.parent_b)
      WHERE tournament_id=? AND state='waiting' AND
      2=(SELECT count(*) FROM tournament_brackets WHERE id IN (n.parent_a,n.parent_b) AND state='finished')`).bind(event.id)
  ]);
  const nodes = await bracket(db,event.id);
  const rules = JSON.parse(event.rules);
  const phaseModes = rules.hybrid ? new Map((await db.prepare(`SELECT m.bracket_id,m.mode FROM mini_tournament_round_modes m
    JOIN tournament_brackets b ON b.id=m.bracket_id WHERE b.tournament_id=?`).bind(event.id).all()).results
    .map(row=>[row.bracket_id,row.mode])) : new Map();
  const fightStatements = [];
  for (const node of nodes.filter(n => n.state === "ready")) {
    const id = `${node.id}-${node.attempt}`;
    if (!node.player_a || !node.player_b) continue;
    const a = {discord_id:node.player_a,character_id:node.character_a};
    const b = {discord_id:node.player_b,character_id:node.character_b};
    const draft = await fightDraft({ id,guild:event.guild_id,a,b,mode:phaseModes.get(node.id) ?? event.mode,ranked:true,theme:event.theme,now,rules });
    // The conditional link and insert share one transaction. Deterministic IDs make retries safe.
    fightStatements.push(
      // The tournament is checked again under the write transaction, before any fight is made.
      insertFight(db,draft,"active",`EXISTS (SELECT 1 FROM tournaments t JOIN tournament_brackets b ON b.tournament_id=t.id
        WHERE t.id=? AND t.state='active' AND b.id=? AND b.state='ready' AND b.attempt=?)`,
        [event.id,node.id,node.attempt]),
      db.prepare(`UPDATE tournament_brackets SET fight_id=?,state='active' WHERE id=? AND state='ready' AND attempt=?
        AND EXISTS(SELECT 1 FROM fights WHERE id=?)`).bind(id,node.id,node.attempt,id),
      db.prepare(`INSERT INTO tournament_matches SELECT id,fight_id,attempt FROM tournament_brackets
        WHERE id=? AND fight_id=? ON CONFLICT DO NOTHING`).bind(node.id,id)
    );
  }
  if (fightStatements.length) await db.batch(fightStatements);
  if (rules.hybrid) {
    const pending = await db.prepare(`SELECT f.id FROM fights f JOIN tournament_matches tm ON tm.fight_id=f.id
      JOIN tournament_brackets b ON b.id=tm.bracket_id AND b.fight_id=f.id
      WHERE b.tournament_id=? AND f.mode='automated' AND f.state='active' AND f.deadline>?
      ORDER BY b.round,b.position LIMIT 2`).bind(event.id,now).all();
    for (const row of pending.results) {
      const fight = await fightById(db,row.id,event.guild_id);
      if (fight) await runAutomated(db,fight,fight.a,now);
    }
  }
  const finals = nodes.filter(node => node.round === nodes.at(-1)?.round);
  if (!finals.length || finals.some(node => node.state !== "finished")) return;
  const podium = [finals[0].winner,finals[0].loser,finals[1]?.winner].filter(Boolean);
  await db.batch([
    ...podium.map((id,i) => db.prepare(`INSERT INTO tournament_placements SELECT id,?,? FROM tournaments WHERE id=? AND state='active'
      ON CONFLICT DO NOTHING`).bind(i+1,id,event.id)),
    db.prepare("UPDATE tournaments SET state='finished',finished_at=? WHERE id=? AND state='active'").bind(now,event.id)
  ]);
}

export async function replayNode(db,event,nodeIdValue,actor,request,now = Date.now()) {
  const results = await db.batch([
    db.prepare(`UPDATE tournament_brackets SET state='ready',fight_id=NULL,attempt=attempt+1 WHERE id=? AND tournament_id=?
      AND state='active' AND EXISTS(SELECT 1 FROM tournaments WHERE id=? AND state='active')
      AND EXISTS(SELECT 1 FROM fights WHERE id=fight_id AND state IN ('finished','cancelled') AND winner IS NULL)
      AND NOT EXISTS(SELECT 1 FROM administrative_audit_logs WHERE id=?)`).bind(nodeIdValue,event.id,event.id,request),
    db.prepare(`INSERT INTO administrative_audit_logs SELECT ?,?,?,?,?,? WHERE changes()=1
      ON CONFLICT DO NOTHING`).bind(request,event.guild_id,actor,"giveaway.replay",JSON.stringify({id:event.id,node:nodeIdValue}),now)
  ]);
  return results[0].meta.changes===1;
}

export async function cancelEvent(db,event,actor,request,now = Date.now()) {
  const result = await db.batch([
    db.prepare("UPDATE tournaments SET state='cancelled',finished_at=? WHERE id=? AND state NOT IN ('finished','cancelled')").bind(now,event.id),
    db.prepare(`INSERT INTO administrative_audit_logs SELECT ?,?,?,?,?,? WHERE changes()=1 ON CONFLICT DO NOTHING`)
      .bind(request,event.guild_id,actor,"giveaway.cancel",JSON.stringify({id:event.id}),now),
    db.prepare(`UPDATE fights SET state='cancelled',reason='tournament_cancelled',finished_at=?,pick_a=NULL,pick_b=NULL
      WHERE state='active' AND id IN (SELECT fight_id FROM tournament_brackets WHERE tournament_id=?)
      AND EXISTS(SELECT 1 FROM tournaments WHERE id=? AND state='cancelled')`).bind(now,event.id,event.id)
  ]);
  return result[0].meta.changes===1;
}

export async function approvePayout(db,event,place,actor,request,now = Date.now(),evidence = null) {
  const results = await db.batch([
    db.prepare(`INSERT INTO tournament_payouts SELECT t.id,p.place,p.player_id,?,?
      FROM tournaments t JOIN tournament_placements p ON p.tournament_id=t.id
      JOIN tournament_prizes r ON r.tournament_id=t.id AND r.place=p.place
      WHERE t.id=? AND t.state='finished' AND p.place=? ON CONFLICT DO NOTHING`).bind(actor,now,event.id,place),
    db.prepare(`INSERT INTO administrative_audit_logs SELECT ?,?,?,?,?,? WHERE changes()=1
      ON CONFLICT DO NOTHING`).bind(request,event.guild_id,actor,"giveaway.payout",JSON.stringify({id:event.id,place,...(evidence ? {evidence} : {})}),now)
  ]);
  return results[0].meta.changes===1;
}

export async function editEvent(db,event,actor,settings,request,now = Date.now()) {
  const {description,artwork,hours,minimum,theme} = settings;
  if (event.state !== "draft") return false;
  if (artwork && new URL(artwork).protocol !== "https:") throw new RangeError("Sponsor artwork must use HTTPS");
  if (hours != null && (!Number.isInteger(hours) || hours<1 || hours>168)) throw new RangeError("Invalid entry window");
  if (minimum != null && (!Number.isInteger(minimum) || minimum<0 || minimum>50)) throw new RangeError("Invalid minimum matches");
  if (theme != null && !themeKeys.includes(theme)) throw new RangeError("Invalid narration theme");
  if ([description,artwork,hours,minimum,theme].every(value=>value == null)) return false;
  const result = await db.batch([
    db.prepare(`UPDATE tournaments SET description=coalesce(?,description),artwork=coalesce(?,artwork),
      entry_ends=coalesce(?,entry_ends),minimum_matches=coalesce(?,minimum_matches),theme=coalesce(?,theme)
      WHERE id=? AND state='draft' AND NOT EXISTS (SELECT 1 FROM administrative_audit_logs WHERE id=?)`)
      .bind(description ?? null,artwork ?? null,hours == null ? null : now+hours*3_600_000,minimum ?? null,theme ?? null,event.id,request),
    db.prepare(`INSERT INTO administrative_audit_logs SELECT ?,?,?,?,?,? WHERE changes()=1 ON CONFLICT(id) DO NOTHING`)
      .bind(request,event.guild_id,actor,"giveaway.edit",JSON.stringify({id:event.id,...settings}),now)
  ]);
  return result[0].meta.changes===1;
}

export async function syncFightEvent(db,fightId) {
  const event = await db.prepare(`SELECT t.* FROM tournament_matches m JOIN tournament_brackets b ON b.id=m.bracket_id
    JOIN tournaments t ON t.id=b.tournament_id WHERE m.fight_id=? AND t.state='active'`).bind(fightId).first();
  if (event) await syncEvent(db,event);
}
