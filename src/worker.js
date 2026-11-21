import { verifyKey } from "discord-interactions";
import { simulateFight } from "./engine/combat.js";
import { getTheme, themeKeys } from "./themes/index.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json" }
});
const reply = (content, ephemeral = true, extra = {}) => ({
  type: 4,
  data: { content, ...(ephemeral ? { flags: 64 } : {}), ...extra }
});
const option = (interaction, name) => {\n  const options = interaction.data?.options ?? [];\n  return options.find(x => x.name === name)?.value ?? options.flatMap(x => x.options ?? []).find(x => x.name === name)?.value;\n};
const button = (label, customId, style) => ({ type: 2, style, label, custom_id: customId });
const actionRow = (...components) => ({ type: 1, components });
const safe = value => String(value ?? "").replace(/[@`*_~|>]/g, "").slice(0, 80);

async function getGuildTheme(db, guildId) {
  const row = await db.prepare("SELECT theme FROM guild_settings WHERE guild_id = ?").bind(guildId).first();
  return row?.theme ?? "underground";
}

async function runFight(env, challenge, guildId) {
  const [a,b] = await Promise.all([
    env.DB.prepare("SELECT * FROM fighters WHERE discord_id = ?").bind(challenge.challenger_id).first(),
    env.DB.prepare("SELECT * FROM fighters WHERE discord_id = ?").bind(challenge.opponent_id).first()
  ]);
  if (!a || !b) throw new Error("A fighter profile no longer exists.");
  const themeKey = challenge.theme || await getGuildTheme(env.DB, guildId);
  const theme = getTheme(themeKey);
  const result = simulateFight(
    { id: a.discord_id, name: a.fighter_name },
    { id: b.discord_id, name: b.fighter_name },
    { theme }
  );
  const winner = result.winner;
  const loser = result.loser;
  await env.DB.batch([
    env.DB.prepare("UPDATE fighters SET wins = wins + 1, xp = xp + 25, streak = streak + 1 WHERE discord_id = ?").bind(winner.id),
    env.DB.prepare("UPDATE fighters SET losses = losses + 1, xp = xp + 10, streak = 0 WHERE discord_id = ?").bind(loser.id),
    env.DB.prepare("INSERT INTO matches (id,guild_id,challenger_id,opponent_id,winner_id,loser_id,theme,narration_json) VALUES (?,?,?,?,?,?,?,?)")
      .bind(crypto.randomUUID(), guildId, a.discord_id, b.discord_id, winner.id, loser.id, themeKey, JSON.stringify(result.log)),
    env.DB.prepare("UPDATE challenges SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'accepted'").bind(challenge.id)
  ]);
  const narration = result.log.map((line, i) => `**${String(i + 1).padStart(2, "0")}** · ${line}`).join("\n");
  const text = narration.length > 3600 ? narration.slice(0, 3550) + "\n…fight log shortened." : narration;
  const aHp = result.remainingHp[a.discord_id];
  const bHp = result.remainingHp[b.discord_id];
  const bar = hp => {
    const filled = Math.max(0, Math.min(10, Math.round(hp / 10)));
    return "█".repeat(filled) + "░".repeat(10 - filled);
  };
  return {
    content: `🥊 **CRASHOUT GUEST LIST — ${theme.name.toUpperCase()}**\n**${safe(a.fighter_name)}**  ${bar(aHp)}  ${aHp}/100 HP\n**${safe(b.fighter_name)}**  ${bar(bHp)}  ${bHp}/100 HP\n\n${text}\n\n🏆 **WINNER: ${safe(winner.name)}**\n+${winner.id === a.discord_id ? "25" : "10"} XP awarded to winner/loser respectively.\nFight length: ${result.turns} rounds.`,
    allowed_mentions: { parse: [] }
  };
}

export default {
  async fetch(request, env) {
    if (request.method === "GET") return new Response("CRASHOUT GUEST LIST is online.", { status: 200 });
    if (request.method !== "POST") return new Response("Method not allowed", { status: 405 });
    const signature = request.headers.get("x-signature-ed25519");
    const timestamp = request.headers.get("x-signature-timestamp");
    const body = await request.text();
    if (!signature || !timestamp || !env.DISCORD_PUBLIC_KEY ||
        !await verifyKey(body, signature, timestamp, env.DISCORD_PUBLIC_KEY)) {
      return new Response("Invalid request signature", { status: 401 });
    }

    let interaction;
    try { interaction = JSON.parse(body); }
    catch { return new Response("Invalid JSON", { status: 400 }); }
    if (interaction.type === 1) return json({ type: 1 });

    const user = interaction.member?.user ?? interaction.user;
    const guildId = interaction.guild_id;
    if (!user || !guildId) return json(reply("Use CRASHOUT GUEST LIST inside a Discord server."));

    try {
      // Button interactions: accept or decline a specific challenge.
      if (interaction.type === 3) {
        const [action, challengeId] = (interaction.data?.custom_id ?? "").split(":");
        if (!["accept", "decline"].includes(action) || !challengeId) return json(reply("That button is no longer valid."));
        const challenge = await env.DB.prepare("SELECT * FROM challenges WHERE id = ? AND guild_id = ?")
          .bind(challengeId, guildId).first();
        if (!challenge || challenge.opponent_id !== user.id) return json(reply("This challenge was not addressed to you."));
        if (challenge.status !== "pending") return json(reply("This challenge has already been handled."));
        if (action === "decline") {
          await env.DB.prepare("UPDATE challenges SET status = 'declined' WHERE id = ? AND status = 'pending'")
            .bind(challengeId).run();
          return json({ type: 7, data: { content: "🚫 **CHALLENGE DECLINED.** The callout is over.", components: [] } });
        }
        const claimed = await env.DB.prepare("UPDATE challenges SET status = 'accepted' WHERE id = ? AND status = 'pending' AND opponent_id = ? RETURNING id")
          .bind(challengeId, user.id).first();
        if (!claimed) return json(reply("Someone already handled this challenge."));
        const result = await runFight(env, challenge, guildId);
        return json({ type: 7, data: { ...result, components: [] } });
      }

      if (interaction.type !== 2) return json(reply("Unsupported interaction."));
      const command = interaction.data?.name;

      if (command === "register") {
        const fighterName = safe(option(interaction, "name") || user.global_name || user.username).trim().slice(0, 24);
        if (!fighterName) return json(reply("Choose a fighter name with at least one visible character."));
        const exists = await env.DB.prepare("SELECT discord_id FROM fighters WHERE discord_id = ?").bind(user.id).first();
        if (exists) return json(reply("You're already on the guest list. Use /profile."));
        await env.DB.prepare("INSERT INTO fighters (discord_id, username, fighter_name) VALUES (?, ?, ?)")
          .bind(user.id, user.username, fighterName).run();
        return json(reply(`🥊 **${fighterName}** is on the guest list.\n100 HP · 10 Strength · 8 Defense · 10 Speed\nYour first fight starts when someone calls you out.`, false));
      }

      if (command === "profile") {
        const target = option(interaction, "player") || user.id;
        const fighter = await env.DB.prepare("SELECT * FROM fighters WHERE discord_id = ?").bind(target).first();
        if (!fighter) return json(reply("No fighter registered yet. Use /register."));
        const total = fighter.wins + fighter.losses;
        const rate = total ? Math.round(fighter.wins / total * 100) : 0;
        return json(reply(`🥊 **${safe(fighter.fighter_name)}**\nRecord: **${fighter.wins}W — ${fighter.losses}L** (${rate}% win rate)\nXP: **${fighter.xp}** · Level: **${Math.floor(fighter.xp / 100) + 1}**\nWin streak: **${fighter.streak}**\nTheme: **${getTheme(fighter.theme).name}**`, false));
      }

      if (command === "challenge") {
        const target = option(interaction, "opponent");
        if (!target || target === user.id) return json(reply("Choose another fighter."));
        const [a,b] = await Promise.all([
          env.DB.prepare("SELECT * FROM fighters WHERE discord_id = ?").bind(user.id).first(),
          env.DB.prepare("SELECT * FROM fighters WHERE discord_id = ?").bind(target).first()
        ]);
        if (!a || !b) return json(reply("Both players must register first."));
        const pending = await env.DB.prepare("SELECT id FROM challenges WHERE guild_id = ? AND status = 'pending' AND ((challenger_id = ? AND opponent_id = ?) OR (challenger_id = ? AND opponent_id = ?))")
          .bind(guildId, user.id, target, target, user.id).first();
        if (pending) return json(reply("There is already a pending challenge between you two."));
        const id = crypto.randomUUID();
        const themeKey = await getGuildTheme(env.DB, guildId);
        await env.DB.prepare("INSERT INTO challenges (id,guild_id,challenger_id,opponent_id,status,theme) VALUES (?,?,?,?,'pending',?)")
          .bind(id, guildId, user.id, target, themeKey).run();
        return json(reply(
          `🥊 **OFFICIAL CALLOUT — ${getTheme(themeKey).name.toUpperCase()}**\n**${safe(a.fighter_name)}** has called out **${safe(b.fighter_name)}**.\n<@${target}>: accept the fight. The bot controls every move.`,
          false,
          { components: [actionRow(button("ACCEPT FIGHT", `accept:${id}`, 3), button("DECLINE", `decline:${id}`, 4))], allowed_mentions: { users: [target] } }
        ));
      }

      if (command === "theme") {
        const sub = interaction.data.options?.[0]?.name;
        if (sub === "set") {
          const selected = option(interaction, "theme");
          if (!themeKeys.includes(selected)) return json(reply("Unknown theme."));
          await env.DB.prepare("INSERT INTO guild_settings (guild_id,theme,updated_by) VALUES (?,?,?) ON CONFLICT(guild_id) DO UPDATE SET theme=excluded.theme, updated_by=excluded.updated_by, updated_at=CURRENT_TIMESTAMP")
            .bind(guildId, selected, user.id).run();
          return json(reply(`Theme updated. This server's next fights will use **${getTheme(selected).name}**.`, false));
        }
        const active = await getGuildTheme(env.DB, guildId);
        return json(reply(`Active server theme: **${getTheme(active).name}**\nAvailable: ${themeKeys.join(", ")}\nAn admin can change it with /theme set.`, false));
      }

      if (command === "leaderboard") {
        const { results } = await env.DB.prepare("SELECT fighter_name,wins,losses,xp,streak FROM fighters ORDER BY wins DESC,xp DESC LIMIT 10").all();
        const lines = results.map((f,i) => `**${i+1}. ${safe(f.fighter_name)}** — ${f.wins}W/${f.losses}L · ${f.xp} XP · ${f.streak} streak`);
        return json(reply(lines.length ? `🏆 **GUEST LIST RANKINGS**\n${lines.join("\n")}` : "No fighters registered yet.", false));
      }
      return json(reply("Unknown command."));
    } catch (error) {
      console.error("interaction_failed", error?.stack ?? error);
      return json(reply("Something went wrong processing that action. No result was posted; try again."));
    }
  }
};
