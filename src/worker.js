import { miniApp, expireMiniApp } from "./miniapp/api.js";
import { verifyKey } from "discord-interactions";
import { dispatch } from "./discord/guest-list.js";
import { reply } from "./discord/ui.js";
import { publishChanged } from "./discord/messages.js";
import { expireDue } from "./game/fights.js";
import { syncEvent, syncFightEvent } from "./game/tournaments.js";

const MAX_INTERACTION_BYTES = 64 * 1024;

async function interactionBytes(request) {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const buffer = new Uint8Array(MAX_INTERACTION_BYTES);
  let size = 0;
  try {
    while (true) {
      const {done,value} = await reader.read();
      if (done) return buffer.subarray(0,size);
      if (size+value.byteLength>buffer.length) {
        await reader.cancel();
        return null;
      }
      buffer.set(value,size);
      size += value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
}

function logError(event,error) {
  console.error(JSON.stringify({ event, message:error?.message }));
}

export default {
  async fetch(request,env,ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/miniapp/")) return miniApp(request,env);
    if (request.method==="GET") {
      if (["/arcade","/arcade/"].includes(url.pathname)) {
        url.pathname = "/arcade/index.html";
        return Response.redirect(url,302);
      }
      if (url.pathname.startsWith("/roster/")) return new Response("Artwork unavailable",{status:404});
      return new Response("CRASHØUT GUEST ŁIST is online.");
    }
    if (request.method!=="POST") return new Response("Method not allowed",{status:405});
    const signature = request.headers.get("x-signature-ed25519");
    const timestamp = request.headers.get("x-signature-timestamp");
    const age = Math.abs(Date.now()-Number(timestamp)*1000);
    if (!/^[0-9a-f]{128}$/i.test(signature ?? "") || !/^[0-9]{10,11}$/.test(timestamp ?? "") ||
        !Number.isFinite(age) || age>300000 || !env.DISCORD_PUBLIC_KEY) {
      return new Response("Invalid request signature",{status:401});
    }
    const body = await interactionBytes(request);
    if (!body) return new Response("Interaction payload too large",{status:413});
    if (!await verifyKey(body,signature,timestamp,env.DISCORD_PUBLIC_KEY)) {
      return new Response("Invalid request signature",{status:401});
    }
    let i;
    try { i = JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(body)); }
    catch { return new Response("Invalid JSON",{status:400}); }
    if (i.type===1) return Response.json({type:1});
    const user = i.member?.user ?? i.user;
    if (!user || !i.guild_id) return Response.json(reply("Open the guest list inside a Discord server."));
    if (![2,3].includes(i.type) || !i.data || !/^\d{17,20}$/.test(i.id ?? "")) return Response.json(reply("Unsupported interaction."));
    const defer = task => ctx.waitUntil(task.catch(error=>logError("background_action_failed",error)));
    try {
      const db = env.DB.withSession("first-primary");
      const operators = (env.GLOBAL_ADMIN_IDS ?? "").split(",").map(id=>id.trim()).filter(Boolean);
      const result = await dispatch({i,user,db,guild:i.guild_id,defer,operators,assetOrigin:url.origin,
        generationTwo:env.DISCORD_GENERATION_II==="1",background:id=>{
        defer(publishChanged(env,id,url.origin));
        defer(syncFightEvent(env.DB.withSession("first-primary"),id));
      }});
      return Response.json(result);
    } catch (error) {
      if (error instanceof RangeError || error instanceof TypeError && error.message==="Invalid URL string.") {
        return Response.json(reply("One of those settings is invalid."));
      }
      logError("discord_interaction_failed",error);
      return Response.json(reply("That action could not be confirmed. Refresh the view to check its status."));
    }
  },
  async scheduled(_event,env) {
    const db = env.DB.withSession("first-primary");
    await expireDue(db);
    if (env.MINIAPP_PUBLIC_ORIGIN) await expireMiniApp(db);
    await db.prepare("DELETE FROM quick_queue WHERE expires_at<=?").bind(Date.now()).run();
    await db.prepare("UPDATE tournaments SET state='closed' WHERE state='open' AND entry_ends<=?").bind(Date.now()).run();
    const {results} = await db.prepare("SELECT * FROM tournaments WHERE state='active' ORDER BY started_at LIMIT 25").all();
    for (const item of results) {
      try { await syncEvent(db,item); }
      catch (error) { logError("tournament_sync_failed",error); }
    }
    await publishChanged(env);
  }
};
