import { approvePayout, bracket, cancelEvent, changeEventState, createEvent, enterEvent, eventById,
  replayNode, setPrizes, startEvent, syncEvent } from "../game/tournaments.js";
import { audit } from "../game/admin.js";
import { ApiError } from "./auth.js";
import { arena, inviteCode, newCode, requestId, validMode } from "./arena.js";

export async function eventList(db,actor) {
  return (await db.prepare(`SELECT t.id,t.name,t.mode,t.sponsor,t.state,t.entry_ends,m.public,
    (SELECT count(*) FROM tournament_entries WHERE tournament_id=t.id) AS entrants
    FROM tournaments t JOIN mini_tournaments m ON t.id=m.event_id WHERE t.guild_id=?
    AND (t.owner=? OR EXISTS(SELECT 1 FROM mini_event_views v WHERE v.event_id=t.id AND v.player_id=?)
      OR m.public=1 AND t.state<>'draft')
    ORDER BY t.created_at DESC LIMIT 35`).bind(arena,actor,actor).all()).results;
}

export async function eventDetails(db,id,actor,admin=false) {
  const event = await eventById(db,arena,id);
  const access = await db.prepare(`SELECT m.*,EXISTS(SELECT 1 FROM mini_event_views v WHERE v.event_id=m.event_id
    AND v.player_id=?) AS invited FROM mini_tournaments m WHERE event_id=?`).bind(actor,id).first();
  const owner = event?.owner===actor;
  if (!event || !access || !owner && !admin && !access.invited && (!access.public || event.state==="draft")) {
    throw new ApiError(404,"event_unavailable","This tournament is unavailable.");
  }
  const [nodes,entries,placements,prizes,modes] = await Promise.all([
    bracket(db,id),
    db.prepare(`SELECT p.discord_id AS id,p.display_name AS name FROM tournament_entries e
      JOIN players p ON p.discord_id=e.player_id WHERE tournament_id=? ORDER BY joined_at`).bind(id).all(),
    db.prepare(`SELECT t.place,p.display_name AS name FROM tournament_placements t
      JOIN players p ON p.discord_id=t.player_id WHERE tournament_id=? ORDER BY place`).bind(id).all(),
    db.prepare(`SELECT n.place,n.kind,n.label,n.amount,p.approved_at FROM tournament_prizes n
      LEFT JOIN tournament_payouts p USING(tournament_id,place) WHERE n.tournament_id=? ORDER BY n.place`).bind(id).all(),
    db.prepare(`SELECT m.bracket_id,m.mode FROM mini_tournament_round_modes m
      JOIN tournament_brackets b ON b.id=m.bracket_id WHERE b.tournament_id=?`).bind(id).all()
  ]);
  const roundModes = new Map(modes.results.map(r=>[r.bracket_id,r.mode]));
  return {id,name:event.name,description:event.description,artwork:event.artwork,sponsor:event.sponsor,
    status:event.state,owner,manage:owner||admin,code:owner ? access.code : null,public:Boolean(access.public),mode:event.mode,
    hybrid:Boolean(JSON.parse(event.rules).hybrid),capacity:event.capacity,ends:event.entry_ends,third:Boolean(event.third_place),
    minimum:event.minimum_matches,entered:entries.results.some(entry=>entry.id===actor),
    entries:entries.results,placements:placements.results,prizes:prizes.results,
    bracket:nodes.map(n=>({id:n.id,round:n.round,position:n.position,a:n.player_a,b:n.player_b,
      winner:n.winner,status:n.state,fight:n.fight_id,reason:n.reason,fightState:n.fight_state,
      mode:roundModes.get(n.id) ?? event.mode}))};
}

export async function openEventCode(db,code,actor) {
  const record = await db.prepare(`SELECT m.event_id FROM mini_tournaments m JOIN tournaments t ON t.id=m.event_id
    WHERE m.code=? AND t.state='open' AND t.entry_ends>?`).bind(inviteCode(code),Date.now()).first();
  if (!record) throw new ApiError(404,"invite_unavailable","This code is expired, claimed, or unavailable.");
  await db.prepare("INSERT INTO mini_event_views VALUES (?,?) ON CONFLICT DO NOTHING").bind(record.event_id,actor).run();
  return eventDetails(db,record.event_id,actor);
}

export async function createTournament(db,actor,body,admin) {
  const id = await requestId(actor,body.key,"tournament");
  const prior = await eventById(db,arena,id);
  if (prior && await db.prepare("SELECT event_id FROM mini_tournaments WHERE event_id=?").bind(id).first()) {
    return eventDetails(db,id,actor,admin);
  }
  const exempt = admin && body.exempt===true;
  const sponsor = await db.prepare("SELECT name FROM mini_sponsors WHERE player_id=?").bind(body.sponsor ?? "").first();
  if (!sponsor && !exempt) throw new ApiError(403,"sponsor_required","Choose an approved sponsor. Arcade administrators can grant an audited exemption.");
  if (body.mode!=="hybrid" && !validMode(body.mode)) throw new ApiError(400,"invalid_mode","Choose a tournament mode.");
  if (typeof body.name!=="string" || !body.name.trim() || body.name.length>80 ||
      typeof body.description!=="string" || !body.description.trim() || body.description.length>360) {
    throw new ApiError(400,"invalid_tournament","Enter a name and description within the limits.");
  }
  const minimum = body.minimum ?? 0;
  if (!Number.isInteger(minimum) || minimum<0 || minimum>50) throw new ApiError(400,"invalid_minimum","Use a minimum of 0 to 50 ranked matches.");
  await createEvent(db,{id,guild:arena,owner:actor,name:body.name.trim(),description:body.description.trim(),
    sponsor:sponsor?.name ?? "Arcade exemption",mode:body.mode==="hybrid" ? "automated" : body.mode,hybrid:body.mode==="hybrid",
    capacity:body.capacity,hours:body.hours,third:body.third===true});
  await db.batch([
    db.prepare("INSERT INTO mini_tournaments VALUES (?,?,?,?) ON CONFLICT(event_id) DO NOTHING")
      .bind(id,newCode(),Number(body.public===true),Number(exempt)),
    db.prepare("UPDATE tournaments SET minimum_matches=? WHERE id=? AND state='draft'").bind(minimum,id),
    ...(exempt ? [audit(db,arena,actor,"miniapp.sponsor_exemption",{id},`mini-exempt:${id}`)] : [])
  ]);
  return eventDetails(db,id,actor,admin);
}

export async function manageEvent(db,id,actor,body,admin) {
  const access = await eventDetails(db,id,actor,admin);
  const event = await eventById(db,arena,id);
  if (body.action==="join") {
    if (!access.entered && !await enterEvent(db,event,actor)) throw new ApiError(409,"entry_unavailable","Registration is closed, full, or eligibility requirements have not been met.");
  } else if (body.action==="withdraw") {
    await db.prepare(`DELETE FROM tournament_entries WHERE tournament_id=? AND player_id=?
      AND EXISTS(SELECT 1 FROM tournaments WHERE id=? AND state='open' AND entry_ends>?)`)
      .bind(id,actor,id,Date.now()).run();
  } else {
    if (!access.manage) throw new ApiError(403,"host_required","Only this host or an arcade administrator can manage the event.");
    const key = await requestId(actor,body.key,`tournament:${id}:${body.action}`);
    let success = true;
    if (["open","close"].includes(body.action)) success = await changeEventState(db,event,actor,body.action,key);
    else if (body.action==="start") {
      if (event.state!=="active") success = await startEvent(db,event,actor,key);
      if (success) await syncEvent(db,{...event,state:"active"});
    } else if (body.action==="cancel") success = await cancelEvent(db,event,actor,key);
    else if (body.action==="replay") {
      success = await replayNode(db,event,body.node,actor,key);
      if (success) await syncEvent(db,event);
    } else if (body.action==="prizes") {
      if (typeof body.label!=="string" || !body.label.trim() || body.label.length>100) throw new ApiError(400,"invalid_prize","Enter a non-cash sponsor prize.");
      success = await setPrizes(db,event,actor,[{kind:"sponsor_item",label:body.label.trim(),amount:0}],key);
    } else if (body.action==="approve") {
      if (!admin) throw new ApiError(403,"admin_required","An arcade administrator must verify sponsor fulfillment.");
      if (!Number.isInteger(body.place) || body.place<1 || body.place>3 ||
          typeof body.evidence!=="string" || body.evidence.trim().length<10 || body.evidence.length>240) {
        throw new ApiError(400,"fulfillment_evidence","Enter a reference or verification note for the sponsor’s fulfillment.");
      }
      success = await approvePayout(db,event,body.place,actor,key,Date.now(),body.evidence.trim());
    } else throw new ApiError(400,"invalid_action","Choose a tournament action.");
    if (!success) throw new ApiError(409,"event_state","That action is unavailable at this stage. Check registration and entrant requirements.");
  }
  return eventDetails(db,id,actor,admin);
}
