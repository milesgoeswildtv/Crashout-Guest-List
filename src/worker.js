import { verifyKey } from "discord.js";
import { simulateFight } from "./engine/combat.js";
import { getTheme } from "./themes/index.js";

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { "content-type": "application/json" }
});
const response = (content, ephemeral = true) => ({
  type: 4, data: { content, flags: ephemeral ? 64 : 0 }
});

export default {
  async fetch(request, env) {
    if (request.method !== "POST") return new Response("CRASHOUT GUEST LIST", { status: 200 });
    const signature = request.headers.get("x-signature-ed25519");
    const timestamp = request.headers.get("x-signature-timestamp");
    const body = await request.text();
    if (!signature || !timestamp || !await verifyKey(body, signature, timestamp, env.DISCORD_PUBLIC_KEY)) {
      return new Response("Invalid request signature", { status: 401 });
    }
    const interaction = JSON.parse(body);
    if (interaction.type === 1) return json({ type: 1 });

    const command = interaction.data?.name;
    const user = interaction.member?.user ?? interaction.user;
    const guildId = interaction.guild_id;
    if (!user || !guildId) return json(response("Use this command inside a server."));

    if (command === "register") {
      const fighterName = interaction.data.options?.find(x => x.name === "name")?.value ?? user.username;
      const exists = await env.DB.prepare("SELECT discord_id FROM fighters WHERE discord_id = ?").bind(user.id).first();
      if (exists) return json(response("You already have a fighter. Use /profile."));
      await env.DB.prepare("INSERT INTO fighters (discord_id, username, fighter_name) VALUES (?, ?, ?)")
        .bind(user.id, user.username, fighterName.slice(0, 24)).run();
      return json(response(`**${fighterName}** is on the guest list. 100 HP. You're in.`));
    }

    if (command === "profile") {
      const target = interaction.data.options?.find(x => x.name === "player")?.value ?? user.id;
      const fighter = await env.DB.prepare("SELECT * FROM fighters WHERE discord_id = ?").bind(target).first();
      if (!fighter) return json(response("No fighter registered yet. Use /register."));
      return json(response(`**${fighter.fighter_name}**\nHP: ${fighter.hp}/100\nRecord: ${fighter.wins}-${fighter.losses}\nXP: ${fighter.xp} · Streak: ${fighter.streak}`));
    }

    if (command === "challenge") {
      const target = interaction.data.options?.find(x => x.name === "opponent")?.value;
      if (!target || target === user.id) return json(response("Choose another fighter."));
      const [a,b] = await Promise.all([
        env.DB.prepare("SELECT * FROM fighters WHERE discord_id = ?").bind(user.id).first(),
        env.DB.prepare("SELECT * FROM fighters WHERE discord_id = ?").bind(target).first()
      ]);
      if (!a || !b) return json(response("Both players must register first."));
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO challenges (id,guild_id,challenger_id,opponent_id) VALUES (?,?,?,?)")
        .bind(id,guildId,user.id,target).run();
      return json({ type: 4, data: { content: `🥊 **CHALLENGE ISSUED**\n<@${user.id}> called out **${a.fighter_name}** vs **${b.fighter_name}**.\n<@${target}> — use `/fight` to accept and let the bot handle the rest.`, allowed_mentions: { users: [target] } } });
    }

    if (command === "fight") {
      const challenge = await env.DB.prepare("SELECT * FROM challenges WHERE guild_id = ? AND opponent_id = ? AND status = 'pending' ORDER BY created_at LIMIT 1")
        .bind(guildId,user.id).first();
      if (!challenge) return json(response("No pending challenge for you."));
      const [a,b] = await Promise.all([
        env.DB.prepare("SELECT * FROM fighters WHERE discord_id = ?").bind(challenge.challenger_id).first(),
        env.DB.prepare("SELECT * FROM fighters WHERE discord_id = ?").bind(challenge.opponent_id).first()
      ]);
      const theme = getTheme(a.theme || "underground");
      const result = simulateFight(
        { id:a.discord_id, name:a.fighter_name },
        { id:b.discord_id, name:b.fighter_name },
        { theme }
      );
      const winner = result.winner, loser = result.loser;
      await env.DB.batch([
        env.DB.prepare("UPDATE fighters SET wins = wins + 1, xp = xp + 25, streak = streak + 1 WHERE discord_id = ?").bind(winner.id),
        env.DB.prepare("UPDATE fighters SET losses = losses + 1, xp = xp + 10, streak = 0 WHERE discord_id = ?").bind(loser.id),
        env.DB.prepare("UPDATE challenges SET status = 'completed' WHERE id = ?").bind(challenge.id),
        env.DB.prepare("INSERT INTO matches (id,guild_id,challenger_id,opponent_id,winner_id,loser_id,theme,narration_json) VALUES (?,?,?,?,?,?,?,?)")
          .bind(crypto.randomUUID(),guildId,a.discord_id,b.discord_id,winner.id,loser.id,a.theme || "underground",JSON.stringify(result.log))
      ]);
      const narration = result.log.map((line,i) => `${i+1}. ${line}`).join("\n");
      return json({ type: 4, data: { content: `🥊 **THE FIGHT IS OVER**\n\n${narration}\n\n🏆 **WINNER: ${winner.name}**\n${a.fighter_name}: ${result.remainingHp[a.discord_id]} HP · ${b.fighter_name}: ${result.remainingHp[b.discord_id]} HP`, allowed_mentions: { parse: [] } } });
    }

    if (command === "leaderboard") {
      const { results } = await env.DB.prepare("SELECT fighter_name,wins,losses,xp FROM fighters ORDER BY wins DESC,xp DESC LIMIT 10").all();
      const lines = results.map((f,i) => `${i+1}. **${f.fighter_name}** — ${f.wins}W / ${f.losses}L · ${f.xp} XP`);
      return json(response(lines.length ? lines.join("\n") : "No fighters registered yet.", false));
    }
    return json(response("Unknown command."));
  }
};
