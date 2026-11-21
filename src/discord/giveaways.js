import { getTheme } from "../themes/index.js";
import { permission, mayManage } from "../game/admin.js";
import { eventById, listEvents, createEvent, enterEvent, changeEventState, setPrizes, splitPrize,
  startEvent, syncEvent, bracket, replayNode, cancelEvent, approvePayout, editEvent } from "../game/tournaments.js";
import { reply, panel, row, button, select, menu, safe, timestamp } from "./ui.js";

export async function giveaways(c) {
  const list = await listEvents(c.db,c.guild);
  if (!list.length) return reply(panel("Giveaways","There are no published giveaways."));
  return reply(panel("Giveaways",list.map(t => `**${safe(t.name)}** · ${t.state}`).join("\n"),
    [select("pickevent:show","Open a giveaway",list.map(t => ({label:t.name.slice(0,100),value:t.id,description:t.state}))),menu]));
}

export async function eventCard(c,event) {
  const [entries,nodes,placements,prizes] = await Promise.all([
    c.db.prepare("SELECT count(*) AS count FROM tournament_entries WHERE tournament_id=?").bind(event.id).first("count"),
    bracket(c.db,event.id),
    c.db.prepare("SELECT * FROM tournament_placements WHERE tournament_id=? ORDER BY place").bind(event.id).all(),
    c.db.prepare(`SELECT r.*,p.approved_at FROM tournament_prizes r LEFT JOIN tournament_payouts p
      ON r.tournament_id=p.tournament_id AND r.place=p.place WHERE r.tournament_id=? ORDER BY place`).bind(event.id).all()
  ]);
  const text = [safe(event.description),`Hosted by **${safe(event.sponsor)}** · ${event.mode} · ${getTheme(event.theme).name} · ${event.state}`,
    `${entries}/${event.capacity} entries · cutoff ${timestamp(event.entry_ends)}`];
  if (event.minimum_matches) text.push(`Requires ${event.minimum_matches} ranked matches in this server.`);
  if (prizes.results.length) text.push(prizes.results.map(p => `#${p.place} · ${p.kind==="credits" ? `${p.amount} in-game credits` : safe(p.label)}${p.approved_at ? " · approved" : ""}`).join("\n"));
  if (placements.results.length) text.push(placements.results.map(p => `**#${p.place}** · <@${p.player_id}>`).join("\n"));
  const components = [];
  if (event.state==="open" && event.entry_ends>Date.now()) components.push(row(button("Enter giveaway",`enter:${event.id}`,3)));
  if (nodes.length) components.push(row(button("View bracket",`bracket:${event.id}:0`)));
  components.push(menu);
  return reply(panel(safe(event.name),text.join("\n\n"),components,{
    footer:{text:`Giveaway ${event.id}`},...(event.artwork ? {thumbnail:{url:event.artwork}} : {})
  }));
}

export async function eventAction(c,action,id,page = 0) {
  const event = await eventById(c.db,c.guild,id);
  if (!event) return reply("This giveaway is unavailable.");
  if (event.state==="draft") {
    const role = await permission(c.db,c.guild,c.user.id,c.i.member?.permissions);
    if (!mayManage(role,c.user.id,event)) return reply("This giveaway is unavailable.");
  }
  if (action==="enter") {
    const joined = await enterEvent(c.db,event,c.user.id);
    return reply(joined ? `You’re entered in **${safe(event.name)}**.` : "Entry is closed, full, already recorded, or requires an active registration.",
      {components:[row(button("View giveaway",`event:${id}`))]});
  }
  if (action==="bracket") {
    const nodes = await bracket(c.db,event.id);
    const pages = Math.ceil(nodes.length/8);
    if (!Number.isInteger(page) || page<0 || page>=pages) return reply("No bracket matches on this page.");
    const current = nodes.slice(page*8,page*8+8);
    const finalRound = nodes.at(-1).round;
    const matchName = n => n.round===finalRound ? n.position===1 ? "Third place" : "Final" : `Round ${n.round} · ${n.position+1}`;
    const description = current.map(n => {
      const contestants = [n.player_a,n.player_b].map(p => p ? `<@${p}>` : "—").join(" / ");
      const status = n.winner ? ` · <@${n.winner}> advances` : n.reason ? ` · ${safe(n.reason)}` : ` · ${n.state}`;
      return `**${matchName(n)}** · ${contestants}${status}`;
    }).join("\n");
    const fights = current.filter(n => n.fight_id);
    const components = fights.length ? [select("pickfight:show","Open a bracket fight",fights.map(n => ({label:matchName(n),value:n.fight_id})))] : [];
    const buttons = [button("Giveaway",`event:${id}`)];
    if (page>0) buttons.push(button("Previous",`bracket:${id}:${page-1}`));
    if (page+1<pages) buttons.push(button("Next",`bracket:${id}:${page+1}`));
    return reply(panel(`${safe(event.name)} · bracket`,description,[...components,row(...buttons)]));
  }
  return eventCard(c,event);
}

export async function organize(c,sub,option) {
  const role = await permission(c.db,c.guild,c.user.id,c.i.member?.permissions);
  if (!role) return reply("Giveaway management requires a server administrator or sponsor role.");
  if (sub==="create") {
    const event = await createEvent(c.db,{id:c.i.id,guild:c.guild,owner:c.user.id,name:option("name"),description:option("description"),
      sponsor:option("sponsor"),artwork:option("artwork"),mode:option("mode"),capacity:option("limit"),
      hours:option("hours") ?? 24,third:option("third-place") ?? false,theme:option("theme")});
    return eventCard(c,event);
  }
  const event = await eventById(c.db,c.guild,option("id"));
  if (!event || !mayManage(role,c.user.id,event)) return reply("You can manage only giveaways you own unless you are a server administrator.");
  let changed;
  const actor = c.user.id, request = c.i.id;
  if (sub==="open" || sub==="close") {
    changed = await changeEventState(c.db,event,actor,sub,request);
    if (!changed && sub==="open") return reply("Registration requires a draft, a future cutoff, and enough organizer credits to fund any credit prizes.");
  }
  if (sub==="edit") changed = await editEvent(c.db,event,actor,{
    description:option("description"),artwork:option("artwork"),hours:option("hours"),minimum:option("minimum-matches"),theme:option("theme")
  },request);
  if (sub==="start") {
    changed = await startEvent(c.db,event,actor,request);
    if (changed) c.defer(syncEvent(c.db,{...event,state:"active"}));
  }
  if (sub==="prizes") {
    const label = option("sponsor-item");
    const total = option("credits");
    if (Boolean(label)===Boolean(total)) return reply("Choose a credit pool or one non-cash sponsor item.");
    const percentages = (option("split") ?? "100").split("/").map(s => Number(s.trim()));
    const prizes = label ? label.split("|").map(value => ({kind:"sponsor_item",label:value.trim(),amount:0})) :
      splitPrize(total,percentages).map(amount => ({kind:"credits",label:"In-game credits",amount}));
    changed = await setPrizes(c.db,event,actor,prizes,request);
  }
  if (sub==="replay") {
    changed = await replayNode(c.db,event,option("match").replace(/-\d+$/,""),actor,request);
    if (changed) c.defer(syncEvent(c.db,event));
  }
  if (sub==="cancel") changed = await cancelEvent(c.db,event,actor,request);
  if (sub==="payout") changed = await approvePayout(c.db,event,option("place"),actor,request);
  if (!changed) return reply("This action is unavailable for the current state or has already been processed.");
  return eventCard(c,await eventById(c.db,c.guild,event.id));
}
