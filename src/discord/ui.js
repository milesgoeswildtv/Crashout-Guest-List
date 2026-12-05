import { fighterFor, assetUrl, appearanceFor } from "../game/characters.js";
import { positions } from "../engine/combat.js";

export const brand = "CRASHØUT GUEST ŁIST";
export const discordText = value => String(value ?? "").replace(/[@`*_~|<>\\]/g,"");
export const safe = value => discordText(value).slice(0,120);
export const positionLabel = category => category==="MID" ? "MED" : category;

export function artwork(fighter,key,origin,display = key==="portrait" ? "thumbnail" : "image") {
  const url = assetUrl(fighter,key,origin);
  return url ? {[display]:{url}} : {};
}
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

const mention = id => /^\d{17,20}$/.test(id) ? `<@${id}>` : "Arcade player";

function bar(hp,max) {
  const count = Math.ceil(8*hp/max);
  return `${"▰".repeat(count)}${"▱".repeat(8-count)}  **${hp}/${max} HP**`;
}

export function fightCard(fight,rounds = [],intro = "",origin) {
  const a = appearanceFor(fighterFor(fight.a_character),fight.a_skin);
  const b = appearanceFor(fighterFor(fight.b_character),fight.b_skin);
  const featured = fight.winner===fight.b ? b : a;
  const rules = JSON.parse(fight.rules);
  const latest = rounds.at(-1);
  const mode = fight.mode==="manual" ? "Manual" : "Automated";
  const terminal = !["pending","active"].includes(fight.state);
  const lines = [
    `**Side A** · ${appearanceName(a)} · ${mention(fight.a)}\n${bar(fight.hp_a,rules.startingHealth)}`,
    `**Side B** · ${appearanceName(b)} · ${mention(fight.b)}\n${bar(fight.hp_b,rules.startingHealth)}`,
    `${mode} · ${fight.ranked ? "Competitive" : "Friendly"}${fight.wager ? ` · ${fight.wager} credits per player` : ""}`,
    latest ? `**Exchange ${latest.round}** · ${positionLabel(latest.pick_a)} / ${positionLabel(latest.pick_b)}\n${discordText(latest.narration)}` : intro
  ];
  const buttons = [];
  if (fight.state==="pending") {
    lines.push(`${mention(fight.b)} has until ${timestamp(fight.deadline)} to answer.`);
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
    lines.push(`**${names[fight.reason] ?? fight.state}**${fight.winner ? ` · ${mention(fight.winner)} wins` : ""}`);
  }
  const secondary = [button("Matchup",`matchup:${fight.id}`)];
  if (rounds.length) secondary.push(button("Battle log",`log:${fight.id}:0`));
  if (fight.commitment) {
    lines.push(`Seed commitment\n\`${fight.commitment}\``);
    if (terminal) secondary.push(button("Verify fight",`proof:${fight.id}`));
  }
  buttons.push(row(...secondary));
  return panel(fight.state==="pending" ? "Official callout" : "The back room",lines.filter(Boolean).join("\n\n"),
    buttons,{footer:{text:`Match ${fight.id}`},...artwork(featured,"portrait",origin)});
}

export function matchupPanel(fight,origin) {
  const sides = [[fight.a,fight.a_character,fight.a_skin],[fight.b,fight.b_character,fight.b_skin]];
  const embeds = sides.map(([player,id,skin],index) => {
    const fighter = appearanceFor(fighterFor(id),skin);
    return {
      title:appearanceName(fighter),color:0xb12b44,
      description:`Side ${index===0 ? "A" : "B"} · ${mention(player)}`,
      fields:positions.map(category=>({
        name:positionLabel(category),value:safe(fighter.moves[category].name)
      })),
      ...artwork(fighter,"portrait",origin)
    };
  });
  return {embeds,components:[row(button("Back to fight",`details:${fight.id}`))]};
}

export function movesPanel(fight,user,origin) {
  const side=user===fight.a ? "a" : "b";
  const fighter = appearanceFor(fighterFor(fight[side+"_character"]),fight[side+"_skin"]);
  return panel(`Exchange ${fight.round} · choose your move`,
    `**${appearanceName(fighter)}**\nYour choice stays private until both players lock.`,
    positions.map((category,i) => {
      const name = safe(fighter.moves[category].name);
      return row(button(`${positionLabel(category)} · ${name}`.slice(0,80),
        `lock:${fight.id}:${fight.round}:${category}`,[4,1,3][i]));
    }),artwork(fighter,"portrait",origin));
}

function appearanceName(fighter) {
  return safe(fighter.skinLabel ? `${fighter.displayName} · ${fighter.skinLabel}` : fighter.displayName);
}
