import { arena as arcadeGuild, eligible } from "../miniapp/arena.js";
import { getPlayer } from "../game/players.js";
import { previewFighterId } from "../game/characters.js";
import { getTheme } from "../themes/index.js";
import { entrance } from "../game/narration.js";
import { verifyProof } from "../game/proof.js";
import { offerFight, answerFight, fightById, fightRounds, lockMove, runAutomated, expireFight, joinQueue, concedeFight, acceptLegacyFight } from "../game/fights.js";
import { history, rivalry } from "../game/records.js";
import { rememberMessage, publishChanged } from "./messages.js";
import { reply, update, row, button, panel, safe, select, menu, timestamp, fightCard, movesPanel, matchupPanel, positionLabel, discordText } from "./ui.js";

export async function guildTheme(db,guild) {
  return await db.prepare("SELECT theme FROM guild_settings WHERE guild_id=?").bind(guild).first("theme") ?? "underground";
}

function rosterPlayer(player,preview) {
  return preview ? {...player,character_id:previewFighterId(player.character_id)} : player;
}

export async function makeChallenge(c,target,mode,ranked,wager) {
  if (!target || target===c.user.id) return reply("Choose another fighter.");
  const [a,b,theme] = await Promise.all([getPlayer(c.db,c.user.id),getPlayer(c.db,target),guildTheme(c.db,c.guild)]);
  if (!a || !b || a.moderated || b.moderated) return reply("Both players need an active guest list registration.");
  const fight = await offerFight(c.db,{id:c.i.id,guild:c.guild,a:rosterPlayer(a,c.generationTwo),
    b:rosterPlayer(b,c.generationTwo),mode,ranked,theme,wager});
  if (!fight) return reply("This pairing has a pending callout or you’ve sent five challenges in the past minute.");
  return reply(fightCard(fight,[],entrance(fight,{a:safe(a.display_name),b:safe(b.display_name)}),c.assetOrigin),
    {allowed_mentions:{parse:[],users:[target]}},false);
}

export async function fightList(c,active) {
  const fights = await history(c.db,c.guild,c.user.id,active);
  const label = active ? "Active matches" : "Match history";
  if (!fights.length) return reply(panel(label,active ? "No open fights." : "No results yet."));
  return reply(panel(label,fights.map(f => `**${safe(f.mode)}** · <@${f.a}> / <@${f.b}> · ${f.winner ? `<@${f.winner}> won` : safe(f.reason ?? f.state)}`).join("\n"),
    [select("pickfight:show","Open a match",fights.map((f,i) => ({label:`Match ${i+1} · ${f.mode} · ${f.reason ?? f.state}`,value:f.id}))),menu]));
}

export async function battle(c,action,id,value,last) {
  const cardFor = (fight,rounds,intro) => fightCard(fight,rounds,intro,c.assetOrigin);
  if (action==="queue") {
    if (!["manual","automated"].includes(id)) return reply("Choose a combat mode.");
    const player = await getPlayer(c.db,c.user.id);
    if (!player || player.moderated) return reply("Register before joining the queue.");
    const fight = await joinQueue(c.db,{id:c.i.id,guild:c.guild,player,
      mode:id,theme:await guildTheme(c.db,c.guild),generationTwo:c.generationTwo});
    if (!fight) return reply(panel("Waiting for a fighter",`Joined the ${id} queue for ten minutes. Check Active matches if you leave this screen.`,
      [row(button("Leave queue","unqueue:now"),button("Active matches","nav:active")),menu]));
    return reply(cardFor(fight),{},false);
  }
  if (action==="unqueue") {
    await c.db.prepare("DELETE FROM quick_queue WHERE guild_id=? AND player_id=?").bind(c.guild,c.user.id).run();
    return update(panel("Queue cleared","You can rejoin from Fight."));
  }
  if (action==="legacy") return bridgeLegacy(c,id,value==="yes");
  let fight = await fightById(c.db,id,c.guild);
  if (!fight && /^[a-f0-9-]{32,90}$/.test(id ?? "")) {
    const crossPlatform = await fightById(c.db,id,arcadeGuild);
    if (crossPlatform && !crossPlatform.b.startsWith("bot:") && [crossPlatform.a,crossPlatform.b].includes(c.user.id)
        && await c.db.prepare("SELECT player_id FROM mini_identities WHERE provider='discord' AND subject=? AND player_id=?")
          .bind(c.user.id,c.user.id).first()) fight = crossPlatform;
  }
  if (!fight && action==="details") return legacyDetails(c,id);
  if (!fight) return reply("This match is unavailable in this server.");
  const participant = [fight.a,fight.b].includes(c.user.id);
  if (["answer","moves","lock","auto","concede"].includes(action) && !participant) return reply("This button is for the fighters.");
  if (action==="answer" && c.user.id!==fight.b) return reply("The challenged player answers the callout.");
  if (["answer","moves","refresh","auto"].includes(action)) await rememberMessage(c.db,fight,c.i);
  const initial = fight;
  fight = await expireFight(c.db,fight);
  if (fight.state !== initial.state || fight.round !== initial.round) c.background(fight.id);
  if (action==="answer") {
    const arcade = fight.guild_id===arcadeGuild;
    if (arcade && value==="yes" && !await eligible(c.db,c.user.id,fight.a)) return reply("The arcade challenger is unavailable.");
    const accepted = await answerFight(c.db,fight,c.user.id,value==="yes",Date.now(),arcade);
    if (!accepted) return reply("This callout expired, was already handled, or one player is ineligible or short on credits.");
    c.background(accepted.id);
    return update(cardFor(accepted,[],accepted.state==="active" ? getTheme(accepted.theme).opening({name:"Side A"},{name:"Side B"}) : ""));
  }
  if (action==="moves") {
    if (fight.state!=="active" || fight.mode!=="manual" || fight.round!==Number(value)) return reply("That exchange has ended. Refresh the fight card.");
    if (fight[c.user.id===fight.a ? "pick_a" : "pick_b"]) return reply("Your move is already locked.");
    return reply(movesPanel(fight,c.user.id,c.assetOrigin));
  }
  if (action==="lock") {
    const resolved = await lockMove(c.db,fight,c.user.id,Number(value),last);
    if (!resolved) return reply("Your move is already locked or this exchange has ended.");
    if (resolved.round!==fight.round) c.background(fight.id);
    if (resolved.round===fight.round) return update(panel("Move locked","Your choice stays private while the other fighter decides.",
      [row(button("Fight status",`details:${fight.id}`))]));
    const card = cardFor(resolved,(await fightRounds(c.db,id)).slice(0,resolved.round-1));
    if (resolved.state==="active") card.components.push(menu);
    return update(card);
  }
  if (action==="concede") {
    if (fight.state!=="active" || fight.mode!=="manual") return reply("Only active manual fights can be forfeited.");
    if (value!=="yes") return reply(panel("Forfeit this fight?","Your opponent wins. Any reserved wager goes to them.",
      [row(button("Confirm forfeit",`concede:${id}:yes`,4),button("Back to fight",`details:${id}`))]));
    const result = await concedeFight(c.db,id,fight.guild_id,c.user.id);
    if (!result) return reply("The fight has already moved on.");
    c.background(id);
    return update(cardFor(result,await fightRounds(c.db,id)));
  }
  if (action==="auto") {
    const result = await runAutomated(c.db,fight,c.user.id);
    const resolved = result ?? fight;
    c.background(fight.id);
    return update(cardFor(resolved,await fightRounds(c.db,id)));
  }
  if (action==="matchup") return reply(matchupPanel(fight,c.assetOrigin));
  if (action==="proof") return proofPanel(c,fight);
  if (action==="log") return logPanel(c,fight,Number(value));
  const data = cardFor(fight,await fightRounds(c.db,id));
  if (action==="refresh") return update(data);
  return reply(data);
}

async function bridgeLegacy(c,id,accept) {
  const old = await c.db.prepare("SELECT * FROM challenges WHERE id=? AND guild_id=?").bind(id,c.guild).first();
  if (!old || old.opponent_id!==c.user.id) return reply("This callout belongs to another player.");
  if (old.status!=="pending") return reply("This callout has already been handled.");
  if (!accept) {
    const declined = await c.db.prepare("UPDATE challenges SET status='declined' WHERE id=? AND status='pending' RETURNING id").bind(id).first();
    return declined ? update(panel("Callout declined","The callout is closed.",[])) : reply("This callout was already handled.");
  }
  const [a,b] = await Promise.all([getPlayer(c.db,old.challenger_id),getPlayer(c.db,old.opponent_id)]);
  if (!a || !b || a.moderated || b.moderated) return reply("Both players need an active registration.");
  const activated = await acceptLegacyFight(c.db,old,a,b);
  if (!activated) return reply("This callout was already handled or another callout is pending.");
  await rememberMessage(c.db,activated,c.i);
  return update(fightCard(activated,[],undefined,c.assetOrigin));
}

async function legacyDetails(c,id) {
  const old = await c.db.prepare("SELECT * FROM matches WHERE id=? AND guild_id=?").bind(id,c.guild).first();
  if (!old) return reply("Match unavailable.");
  const log = JSON.parse(old.narration_json).slice(0,20).map(safe).join("\n");
  return reply(panel("Archived fight",`<@${old.challenger_id}> / <@${old.opponent_id}> · winner <@${old.winner_id}>\n\n${log}`));
}

async function logPanel(c,fight,page) {
  const rounds = await fightRounds(c.db,fight.id);
  if (!Number.isInteger(page) || page<0 || page*4>=rounds.length) return reply("No exchanges on this page.");
  const lines = rounds.slice(page*4,page*4+4).map(r => `**Exchange ${r.round}** · ${positionLabel(r.pick_a)} / ${positionLabel(r.pick_b)}\n${discordText(r.narration)}\nHealth ${r.hp_a} / ${r.hp_b}`);
  const buttons = [];
  if (page>0) buttons.push(button("Previous",`log:${fight.id}:${page-1}`));
  if ((page+1)*4<rounds.length) buttons.push(button("Next",`log:${fight.id}:${page+1}`));
  return reply(panel("Battle log",lines.join("\n\n"),buttons.length ? [row(...buttons)] : []));
}

async function proofPanel(c,fight) {
  if (fight.mode!=="automated" || ["active","pending"].includes(fight.state)) return reply("The seed is sealed until the fight ends.");
  const rounds = await fightRounds(c.db,fight.id);
  const verified = await verifyProof(fight,rounds);
  const {id,a,b,commitment,secret_seed,state,reason,winner,hp_a,hp_b,round,rules} = fight;
  const compact = { id,a,b,commitment,secret_seed,state,reason,winner,hp_a,hp_b,round,rules:JSON.parse(rules),
    exchanges:rounds.map(r => [r.round,r.pick_a,r.pick_b,r.damage_a,r.damage_b,r.hp_a,r.hp_b,r.result,r.winner]) };
  return reply(panel("Fight verification",`${verified ? "Commitment and exchanges replay correctly." : "Verification failed."}\n`+
    `SHA-256 and HMAC-SHA-256 · protocol crashout-auto-v1\n\`\`\`json\n${JSON.stringify(compact)}\n\`\`\``,[]));
}

export async function showRivalry(c,target) {
  if (!target || target===c.user.id) return reply("Choose another player.");
  const result = await rivalry(c.db,c.guild,c.user.id,target);
  return reply(panel("Head to head",`<@${c.user.id}> / <@${target}>\n${result.encounters} encounters · ${result.wins}W / ${result.losses}L / ${result.draws}D\n`+
    (result.last ? `Last encounter ${timestamp(result.last.finished_at)} · ${result.last.winner ? `<@${result.last.winner}> won · ${result.streak} straight` : "draw"}` : "No competitive encounters yet.")));
}

export function scheduleBattleUpdate(c,id) {
  c.ctx.waitUntil(publishChanged(c.env,id).catch(error => console.error(JSON.stringify({event:"fight_message_error",message:error.message}))));
}
