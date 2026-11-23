import { fightById, fightRounds } from "../game/fights.js";
import { fightCard } from "./ui.js";

export async function rememberMessage(db,fight,interaction) {
  const message = interaction.message;
  if (!message?.id || message.flags & 64 || !interaction.channel_id) return;
  await db.prepare(`INSERT INTO discord_fight_messages (fight_id,channel_id,message_id,published_state,published_round)
    VALUES (?,?,?,?,?) ON CONFLICT(fight_id) DO NOTHING`)
    .bind(fight.id,interaction.channel_id,message.id,fight.state,fight.round).run();
}

async function publish(env,id,origin) {
  const db = env.DB.withSession("first-primary");
  const now = Date.now();
  const lease = crypto.randomUUID();
  const message = await db.prepare(`UPDATE discord_fight_messages SET lease=?,lease_until=?
    WHERE fight_id=? AND lease_until<=? AND EXISTS(SELECT 1 FROM fights
      WHERE id=? AND (published_state IS NOT state OR published_round IS NOT round)) RETURNING *`)
    .bind(lease,now+30_000,id,now,id).first();
  if (!message) return;
  try {
    const guild = await db.prepare("SELECT guild_id FROM fights WHERE id=?").bind(id).first("guild_id");
    const fight = await fightById(db,id,guild);
    const rounds = await fightRounds(db,id);
    const card = fightCard(fight,rounds.slice(0,fight.round-1),undefined,origin);
    const response = await fetch(`https://discord.com/api/v10/channels/${message.channel_id}/messages/${message.message_id}`,{
      method:"PATCH",headers:{authorization:`Bot ${env.DISCORD_TOKEN}`,"content-type":"application/json"},
      body:JSON.stringify({content:"",...card,allowed_mentions:{parse:[]}}),signal:AbortSignal.timeout(5000)
    });
    if (!response.ok && response.status!==404) {
      console.warn(JSON.stringify({event:"fight_message_publish_failed",fight:id,status:response.status}));
      return;
    }
    await db.prepare(`UPDATE discord_fight_messages SET published_state=?,published_round=?
      WHERE fight_id=? AND lease=?`).bind(fight.state,fight.round,id,lease).run();
  } finally {
    await db.prepare("UPDATE discord_fight_messages SET lease=NULL,lease_until=0 WHERE fight_id=? AND lease=?")
      .bind(id,lease).run();
  }
}

export async function publishChanged(env,id,origin) {
  if (!env.DISCORD_TOKEN) return;
  if (id) return publish(env,id,origin);
  const db = env.DB.withSession("first-primary");
  const {results} = await db.prepare(`SELECT m.fight_id FROM discord_fight_messages m JOIN fights f ON f.id=m.fight_id
    WHERE (published_state IS NOT state OR published_round IS NOT round) AND lease_until<=? LIMIT 20`).bind(Date.now()).all();
  for (const group of Array.from({length:Math.ceil(results.length/5)},(_,i)=>results.slice(i*5,i*5+5))) {
    const outcomes = await Promise.allSettled(group.map(row=>publish(env,row.fight_id)));
    for (const result of outcomes) {
      if (result.status==="rejected") console.error(JSON.stringify({event:"fight_message_error",message:result.reason?.message}));
    }
  }
}
