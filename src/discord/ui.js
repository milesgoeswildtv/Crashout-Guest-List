import { fighterFor, assetUrl } from "../game/characters.js";
import { positions } from "../engine/combat.js";

export const brand = "CRASHØUT GUEST ŁIST";
export const safe = value => String(value ?? "").replace(/[@`*_~|<>\\]/g,"").slice(0,120);
const names = { challenge_expired:"Callout expired", forfeit:"Forfeit", timeout:"Timeout · neither player locked",
  knockout:"Knockout", simultaneous_knockout:"Simultaneous knockout", decision:"Decision", draw:"Draw",
  declined:"Callout declined", admin_cancelled:"Cancelled by an administrator", automation_expired:"Automated fight expired",
  tournament_cancelled:"Giveaway cancelled" };

export const button = (label,id,style=2) => ({type:2,style,label,custom_id:id});
export const row = (...components) => ({type:1,components});
export const select = (id,placeholder,options) => row({type:3,custom_id:id,placeholder,options});
export const userSelect = id => row({type:5,custom_id:id,placeholder:"Choose an opponent"});
export const menu = row(button("Guest list","nav:menu"));
export const timestamp = (time,style="R") => `<t:${Math.floor(time/1000)}:${style}>`;

export function reply(content,extra = {},ephemeral = true) {
  return { type:4,data:{ ...(typeof content==="string" ? {content} : content), ...extra,
    ...(ephemeral ? {flags:64} : {}),allowed_mentions:extra.allowed_mentions ?? {parse:[]} } };
}

export const update = data => ({type:7,data:{content:"",embeds:[],...data,allowed_mentions:data.allowed_mentions ?? {parse:[]}}});
export const panel = (title,description,components = [menu],extra = {}) => ({
  embeds:[{title,description,color:0xb12b44,...extra}],components
});

function bar(hp,max) {
  const count = Math.ceil(8*hp/max);
  return `${"▰".repeat(count)}${"▱".repeat(8-count)}  **${hp}/${max} HP**`;
}

export function fightCard(fight,rounds = [],intro = "") {
  const a = fighterFor(fight.a_character), b = fighterFor(fight.b_character);
  const rules = JSON.parse(fight.rules);
  const latest = rounds.at(-1);
  const mode = fight.mode==="manual" ? "Manual" : "Automated";
  const terminal = !["pending","active"].includes(fight.state);
  const lines = [
    `**Side A** · <@${fight.a}> · ${safe(a.displayName)}\n${bar(fight.hp_a,rules.startingHealth)}`,
    `**Side B** · <@${fight.b}> · ${safe(b.displayName)}\n${bar(fight.hp_b,rules.startingHealth)}`,
    `${mode} · ${fight.ranked ? "Competitive" : "Friendly"}${fight.wager ? ` · ${fight.wager} credits per player` : ""}`,
    latest ? `**Exchange ${latest.round}** · ${latest.pick_a} / ${latest.pick_b}\n${latest.narration}` : intro
  ];
  const buttons = [];
  if (fight.state==="pending") {
    lines.push(`<@${fight.b}> has until ${timestamp(fight.deadline)} to answer.`);
    buttons.push(row(button("Accept",`answer:${fight.id}:yes`,3),button("Decline",`answer:${fight.id}:no`,4)));
  }
  if (fight.state==="active") {
    if (fight.mode==="manual") {
      lines.push(`**Exchange ${fight.round}** · lock a move by ${timestamp(fight.deadline)}. ${rules.timeoutPolicy==="forfeit" ? "If only one fighter locks, the other forfeits." : "A missing lock ends the match without a winner."}`);
      buttons.push(row(button("Choose move",`moves:${fight.id}:${fight.round}`,1),button("Refresh",`refresh:${fight.id}`),button("Forfeit",`concede:${fight.id}`)));
    } else {
      lines.push(`Ready to run. Either fighter can start before ${timestamp(fight.deadline)}.`);
      buttons.push(row(button("Run fight",`auto:${fight.id}`,1)));
    }
  }
  if (terminal) {
    lines.push(`**${names[fight.reason] ?? fight.state}**${fight.winner ? ` · <@${fight.winner}> wins` : ""}`);

  }
  if (rounds.length) buttons.push(row(button("Battle log",`log:${fight.id}:0`)));
  if (fight.commitment) {
    lines.push(`Seed commitment\n\`${fight.commitment}\``);
    if (terminal) buttons.push(row(button("Verify fight",`proof:${fight.id}`)));
  }
  return panel(fight.state==="pending" ? "Official callout" : "The back room",lines.filter(Boolean).join("\n\n"),
    buttons,{footer:{text:`Match ${fight.id}`},...(assetUrl(a,"portrait") ? {thumbnail:{url:assetUrl(a,"portrait")}} : {})});
}

export function movesPanel(fight,user) {
  const fighter = fighterFor(user===fight.a ? fight.a_character : fight.b_character);
  return panel(`Exchange ${fight.round} · choose your move`,
    `${safe(fighter.displayName)}\nYour move locks once and stays private until both players lock.`,
    [row(...positions.map((category,i) => {
      const name = fighter.moves[category].name;
      return button((name===category ? name : `${category} · ${name}`).slice(0,80),`lock:${fight.id}:${fight.round}:${category}`,[4,1,3][i]);
    }))]);
}
