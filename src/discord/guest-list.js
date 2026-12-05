import { appearanceFor, rosterFor, fighterFor, character, selectable } from "../game/characters.js";
import { getPlayer, register, selectCharacter, playerSkins, equipSkin } from "../game/players.js";
import { balance, buy, claimStarter, equip, inventory, shop } from "../game/economy.js";
import { totals, history, leaderboard, rankingMetrics, featured } from "../game/records.js";
import { getTheme, themeKeys } from "../themes/index.js";
import { audit, permission } from "../game/admin.js";
import { fightById } from "../game/fights.js";
import { battle, fightList, guildTheme, makeChallenge, showRivalry } from "./battle.js";
import { giveaways, eventAction, organize } from "./giveaways.js";
import { brand, button, row, select, userSelect, reply, update, panel, menu, safe, artwork } from "./ui.js";
import { fighterMoves, rosterPanel, rosterPageSize } from "./roster.js";

function home() {
  return panel(brand,"Everybody’s invited. Pick where you’re headed.",[
    row(button("Fight","nav:fight",1),button("Fighters","nav:fighter",1),button("Challenges","nav:challenges")),
    row(button("Giveaways","nav:giveaways"),button("Shop","nav:shop"),button("Leaderboards","nav:leaderboard")),
    row(button("Profile","nav:profile"),button("Help","nav:help"),button("Register","nav:register"))
  ]);
}

const modes = (prefix,target="") => row(button("Manual",`${prefix}:manual${target}`,1),button("Automated",`${prefix}:automated${target}`,3));
const modeHelp = "Manual gives each fighter private move buttons. Automated uses a committed seed to select both moves.";
const rankings = {wins:"Overall wins",rate:"Win percentage · 5 matches minimum",crowns:"Tournament victories",reputation:"Reputation",streak:"Win streak",played:"Matches played"};

async function profile(c,id) {
  const p = await getPlayer(c.db,id);
  if (!p) return reply("That player is off the list. Use /register to join.");
  const [stats,matches,credits,items,placements,skins] = await Promise.all([
    totals(c.db,c.guild,id),history(c.db,c.guild,id),balance(c.db,id),inventory(c.db,id),
    c.db.prepare(`SELECT p.place,t.name FROM tournament_placements p JOIN tournaments t ON t.id=p.tournament_id
      WHERE p.player_id=? AND t.guild_id=? ORDER BY t.finished_at DESC LIMIT 3`).bind(id,c.guild).all(),playerSkins(c.db,id)
  ]);
  const fighter = appearanceFor(fighterFor(p.character_id),skins[p.character_id]);
  const avatar = p.avatar ? `https://cdn.discordapp.com/avatars/${p.discord_id}/${p.avatar}.png?size=128` :
    `https://cdn.discordapp.com/embed/avatars/${(BigInt(p.discord_id)>>22n)%6n}.png`;
  const rep = stats.wins*3 + stats.played-stats.wins + stats.crowns*10;
  const lines = [
    `@${safe(p.username)} · ${safe(fighter.displayName)}`,
    ...([p.username,p.display_name].includes(p.fighter_name) ? [] : [`Arena alias · ${safe(p.fighter_name)}`]),
    `**${stats.wins}W / ${stats.losses}L / ${stats.draws}D** · ${stats.played ? Math.round(stats.wins*100/stats.played) : 0}% wins · ${stats.knockouts} KOs`,
    `${stats.appearances} giveaway appearances · ${stats.crowns} titles`,
    `${rep} reputation · ${credits} credits · ${stats.earned} credits earned`,
    ...items.filter(i=>i.equipped).map(i=>`Equipped · ${safe(i.name)}`),
    ...placements.results.map(r=>`Giveaway placement · #${r.place} · ${safe(r.name)}`),
    ...matches.slice(0,3).map(f=>`Recent · <@${f.a===id ? f.b : f.a}> · ${f.winner ? f.winner===id ? "win" : "loss" : safe(f.reason)}`)
  ];
  return reply(panel(safe(p.display_name),lines.join("\n"),id===c.user.id ? [row(button("Match history","nav:history"),button("My fighter","nav:fighter")),menu] : [menu],
    {thumbnail:{url:avatar},...artwork(fighter,"portrait",c.assetOrigin,"image")}));
}

async function showShop(c,owned) {
  const player = await getPlayer(c.db,c.user.id);
  if (!player) return reply(panel("Guest list registration required","Join to use the shop.",[row(button("Register","nav:register")),menu]));
  const [items,credits] = await Promise.all([owned ? inventory(c.db,c.user.id) : shop(c.db),balance(c.db,c.user.id)]);
  const txt = items.map(i => `**${safe(i.name)}** · ${owned ? i.equipped ? "Equipped" : safe(i.description) : `${i.price} credits · ${safe(i.description)}`}`);
  const components = [];
  if (items.length) components.push(select(owned ? "equip:select" : "buy:select",owned ? "Equip a cosmetic" : "Review an item",
    items.map(i => ({label:i.name.slice(0,100),value:i.id}))));
  if (!owned) components.push(row(button("Claim starter credits","starter:now",3),button("Inventory","nav:inventory")));
  components.push(menu);
  return reply(panel(owned ? "Inventory" : "The shop",`**${credits} credits**\n\n${txt.join("\n") || "No items to show."}`,components));
}

async function selectBuy(c,id,confirm) {
  if (confirm) {
    const result = await buy(c.db,c.user.id,id,c.i.id);
    return reply(panel(result ? "Purchase complete" : "Purchase unavailable",
      result ? "Your item is in your inventory." : "Check your balance and inventory. Owned items can only be purchased once.",
      [row(button("Inventory","nav:inventory"),button("Shop","nav:shop")),menu]));
  }
  const item = await c.db.prepare("SELECT * FROM shop_items WHERE id=? AND active=1").bind(id).first();
  if (!item) return reply("This item is unavailable.");
  return reply(panel(safe(item.name),`${safe(item.description)} · **${item.price} credits**`,
    [row(button("Confirm purchase",`purchase:${item.id}`,3),button("Back to shop","nav:shop"))]));
}

async function showRankings(c,metric="wins") {
  if (!rankingMetrics.includes(metric)) metric="wins";
  const results = await leaderboard(c.db,c.guild,metric);
  return reply(panel(rankings[metric],results.length
    ? results.map((p,i)=>`**${i+1}.** ${safe(p.display_name)} · ${Math.round(p[metric])}${metric==="rate" ? "%" : ""}`).join("\n")
    : "No eligible results yet.",[select("ranking:show","Choose a leaderboard",rankingMetrics.map(key=>({label:rankings[key],value:key,default:key===metric}))),menu]));
}

function options(i) {
  return name => {
    const list = i.data?.options ?? [];
    return list.find(x=>x.name===name)?.value ?? list.flatMap(x=>x.options ?? []).find(x=>x.name===name)?.value;
  };
}

async function theme(c,sub,themeKey) {
  if (sub!=="set") return reply(panel("Fight theme",`**${getTheme(await guildTheme(c.db,c.guild)).name}** · available themes ${themeKeys.join(", ")}`));
  if (await permission(c.db,c.guild,c.user.id,c.i.member?.permissions)!=="administrator") return reply("Only a server administrator can change the theme.");
  if (!themeKeys.includes(themeKey)) return reply("Choose a listed theme.");
  await c.db.batch([
    c.db.prepare(`INSERT INTO guild_settings(guild_id,theme,updated_by) VALUES (?,?,?) ON CONFLICT(guild_id) DO UPDATE
      SET theme=excluded.theme,updated_by=excluded.updated_by,updated_at=CURRENT_TIMESTAMP`).bind(c.guild,themeKey,c.user.id),
    audit(c.db,c.guild,c.user.id,"theme.set",{theme:themeKey},c.i.id)
  ]);
  return reply(panel("Fight theme updated",`Future callouts will use **${getTheme(themeKey).name}**.`));
}

async function admin(c,sub,option) {
  if (await permission(c.db,c.guild,c.user.id,c.i.member?.permissions)!=="administrator") return reply("This action requires a server administrator.");
  if (["ledger","grant","moderate","shop-item"].includes(sub) && !c.operators.includes(c.user.id)) {
    return reply("This action requires a global game operator.");
  }
  const id = option("id"), target = option("player");
  const action = `admin.${sub}`;
  const log = audit(c.db,c.guild,c.user.id,action,{id,target,amount:option("credits")},c.i.id);
  if (sub==="health") {
    await c.db.prepare("SELECT count(*) FROM players").first();
    return reply("Worker and D1 are responding.");
  }
  if (sub==="ledger") {
    const {results} = await c.db.prepare("SELECT delta,reason,reference FROM currency_transactions WHERE player_id=? ORDER BY created_at DESC LIMIT 10").bind(target).all();
    await log.run();
    return reply(panel("Currency ledger",`<@${target}>\n${results.map(r=>`${r.delta>0 ? "+" : ""}${r.delta} · ${safe(r.reason)} · ${safe(r.reference)}`).join("\n") || "No entries."}`));
  }
  let statement;
  if (sub==="grant") {
    statement = c.db.prepare(`INSERT INTO currency_transactions
      SELECT ?,discord_id,?,'admin_grant',?,? FROM players WHERE discord_id=? ON CONFLICT(id) DO NOTHING`)
      .bind(`grant:${c.i.id}`,option("credits"),c.i.id,Date.now(),target);
  } else if (sub==="sponsor") {
    statement = option("enabled")
      ? c.db.prepare("INSERT INTO administrative_roles VALUES (?,?,'sponsor') ON CONFLICT DO NOTHING").bind(c.guild,target)
      : c.db.prepare("DELETE FROM administrative_roles WHERE guild_id=? AND user_id=? AND role='sponsor'").bind(c.guild,target);
  } else if (sub==="moderate") {
    statement = c.db.prepare("UPDATE players SET moderated=? WHERE discord_id=?").bind(Number(option("blocked")),target);
  } else if (sub==="cancel-fight") {
    statement = c.db.prepare(`UPDATE fights SET state='cancelled',reason='admin_cancelled',finished_at=?,pick_a=NULL,pick_b=NULL
      WHERE id=? AND guild_id=? AND state IN ('pending','active')`).bind(Date.now(),id,c.guild);
  } else if (sub==="shop-item") {
    statement = c.db.prepare("UPDATE shop_items SET active=? WHERE id=?").bind(Number(option("enabled")),id);
  } else if (sub==="feature") {
    const fight = await fightById(c.db,id,c.guild);
    if (fight?.state!=="finished") return reply("Choose a finished match from this server.");
    statement = c.db.prepare(`INSERT INTO featured_fights VALUES (?,?,?) ON CONFLICT(guild_id,day) DO UPDATE SET fight_id=excluded.fight_id`)
      .bind(c.guild,new Date().toISOString().slice(0,10),id);
  }
  if (!statement) return reply("Unknown admin action.");
  const result = await c.db.batch([statement,log]);
  if (sub==="cancel-fight" && result[0].meta.changes) c.background(id);
  return reply(result[0].meta.changes ? "Action recorded." : "No records changed.");
}

async function registerPlayer(c) {
  const display = c.i.member?.nick ?? c.user.global_name ?? c.user.username;
  await register(c.db,c.user,display,options(c.i)("name"));
}

async function fighterRoster(c,player,id) {
  const skins=c.generationTwo && player ? await playerSkins(c.db,c.user.id) : {};
  return rosterPanel(player,id,c.assetOrigin,{preview:c.generationTwo,skins});
}

async function navigate(c,name) {
  if (name==="menu") return reply(home());
  if (name==="register") {
    await registerPlayer(c);
    const p = await getPlayer(c.db,c.user.id);
    return reply(await fighterRoster(c,p,null));
  }
  if (name==="fight") {
    const f = await featured(c.db,c.guild,new Date().toISOString().slice(0,10));
    return reply(panel("Fight",modeHelp,[
      row(button("Quick 1v1","nav:quick",1),button("Challenge","nav:challenges"),button("Giveaway","nav:giveaways")),
      row(button("Active matches","nav:active"),button("History","nav:history"),...(f ? [button("Fight of the day",`details:${f.id}`)] : [])),menu
    ]));
  }
  if (name==="quick") return reply(panel("Quick 1v1",`Friendly matchmaking. ${modeHelp}`,[modes("queue"),menu]));
  if (name==="challenges") return reply(panel("Challenge a player","Choose an opponent. For a friendly match or a wager, use /challenge.",[userSelect("opponent:pick"),menu]));
  if (name==="fighter") {
    const player = await getPlayer(c.db,c.user.id);
    return reply(await fighterRoster(c,player,null));
  }
  if (name==="profile") return profile(c,c.user.id);
  if (name==="giveaways") return giveaways(c);
  if (name==="leaderboard") return showRankings(c);
  if (name==="shop" || name==="inventory") return showShop(c,name==="inventory");
  if (name==="active" || name==="history") return fightList(c,name==="active");
  if (name==="help") return reply(panel("Guest list help",`Register, select a free fighter, then open Fight. ${modeHelp}\nMED beats HIGH, LOW beats MED, HIGH beats LOW. Matching picks deal zero.\nWagers use non-redeemable credits. Leaderboards count one ranked 1v1 per pairing each UTC day.`));
  return reply("That menu is unavailable.");
}

const battleActions = ["answer","moves","lock","auto","concede","refresh","details","matchup","proof","log","queue","unqueue"];
export async function dispatch(c) {
  const i = c.i, option = options(i), sub = i.data.options?.[0]?.name;
  if (i.type===2) {
    switch (i.data.name) {
      case "guestlist": return navigate(c,"menu");
      case "profile": return profile(c,option("player") ?? c.user.id);
      case "challenge": return makeChallenge(c,option("opponent"),option("mode") ?? "automated",!(option("friendly") ?? false),option("wager") ?? 0);
      case "match": return battle(c,"details",option("id"));
      case "rivalry": return showRivalry(c,option("player"));
      case "theme": return theme(c,sub,option("theme"));
      case "giveaway": return organize(c,sub,option);
      case "arena-admin": return admin(c,sub,option);
      default: return navigate(c,i.data.name);
    }
  }
  const [action,id,value,last] = (i.data.custom_id ?? "").split(":");
  const picked = i.data.values?.[0];
  if (action==="nav") return navigate(c,id);
  if (action==="accept" || action==="decline") return battle(c,"legacy",id,action==="accept" ? "yes" : "no");
  if (battleActions.includes(action)) return battle(c,action,id,value,last);
  if (action==="pickfight") return battle(c,"details",picked);
  if (action==="opponent" && /^\d{17,20}$/.test(picked ?? "")) return reply(panel("Choose a combat mode",modeHelp,[modes("callout",`:${picked}`),menu]));
  if (action==="callout" && ["manual","automated"].includes(id) && /^\d{17,20}$/.test(value ?? "")) return makeChallenge(c,value,id,true,0);
  if (action==="roster" || action==="browse-fighter" || action==="roster-page") {
    const fighter = action==="roster-page" ? rosterFor(c.generationTwo)[Number(id)*rosterPageSize] : character(action==="roster" ? picked : id);
    if (!selectable(fighter,c.generationTwo)) return reply("That fighter is unavailable.");
    return update(await fighterRoster(c,await getPlayer(c.db,c.user.id),fighter.id));
  }
  if (action==="skin") {
    const player=await getPlayer(c.db,c.user.id);
    if (!player) return reply("Register before equipping a skin.");
    if (!await equipSkin(c.db,c.user.id,id,picked,c.generationTwo)) return reply("That skin is unavailable for this fighter.");
    return update(await fighterRoster(c,player,id));
  }
  if (action==="fighter-moves" && selectable(character(id),c.generationTwo)) {
    const skins=await playerSkins(c.db,c.user.id);
    return update(fighterMoves(appearanceFor(character(id),skins[id]),c.assetOrigin));
  }
  if (action==="choose" || action==="register-fighter") {
    const fighter = character(id);
    if (!selectable(fighter,c.generationTwo)) return reply("That fighter is unavailable.");
    if (action==="register-fighter") await registerPlayer(c);
    const selected = await selectCharacter(c.db,c.user.id,id,c.generationTwo);
    if (!selected) return reply(panel("Join the Guest List",`Register and select **${safe(fighter.displayName)}**.`,
      [row(button("Register and select",`register-fighter:${id}`,1)),menu]));
    return update(await fighterRoster(c,selected,id));
  }
  if (action==="pickevent") return eventAction(c,"event",picked);
  if (["event","enter","bracket"].includes(action)) return eventAction(c,action,id,Number(value ?? 0));
  if (action==="ranking") return showRankings(c,picked);
  if (action==="buy") return selectBuy(c,picked,false);
  if (action==="purchase") return selectBuy(c,id,true);
  if (action==="starter") {
    const grant = await claimStarter(c.db,c.user.id);
    return reply(panel("Starter credits",grant ? "100 credits added to your balance." : "Already claimed or registration unavailable.",
      [row(button("Shop","nav:shop")),menu]));
  }
  if (action==="equip") return reply(await equip(c.db,c.user.id,picked) ? "Cosmetic equipped." : "That item is missing from your inventory.",
    {components:[row(button("Inventory","nav:inventory")),menu]});
  return reply("That interaction is unavailable.");
}
