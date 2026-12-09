import { ApiError, beginDiscord, completeDiscord, developmentLogin, digest, getSession, limit,
  localEnabled, sessionCookie, telegramLogin, unlink } from "./auth.js";
import { accessibleFight, arena, catalog, claimInvite, createMatch, fightAction,
  ownedInvite, previewInvite, proofFor, publicPlayers, snapshot } from "./arena.js";
import { createTournament, eventDetails, eventList, manageEvent, openEventCode } from "./events.js";
import { equipSkin, getPlayer, playerSkins, selectCharacter } from "../game/players.js";
import { balance, claimStarter, inventory } from "../game/economy.js";
import { history, leaderboard, totals } from "../game/records.js";
import { audit } from "../game/admin.js";

import { familyFor, matchAppearance, networkRequest, resolvedAppearance } from "../game/armory.js";

const base = "/api/miniapp";
const network = "https://crashout-network.pages.dev/";
const json = (value,status=200,headers={}) => Response.json(value,{status,headers:{"cache-control":"no-store","x-content-type-options":"nosniff",...headers}});
const denied = () => new ApiError(401,"sign_in","Sign in to enter the arcade.");

async function bodyOf(request) {
  if (!request.headers.get("content-type")?.startsWith("application/json") || !request.body) {
    throw new ApiError(400,"invalid_json","Send a valid game request.");
  }
  const reader = request.body.getReader();
  const buffer = new Uint8Array(16*1024);
  let index = 0;
  while (true) {
    const {done,value} = await reader.read();
    if (done) break;
    if (index+value.length>buffer.length) {
      await reader.cancel();
      throw new ApiError(413,"body_limit","This request is too large.");
    }
    buffer.set(value,index);
    index += value.length;
  }
  try {
    const value = JSON.parse(new TextDecoder().decode(buffer.subarray(0,index)));
    if (value && typeof value==="object" && !Array.isArray(value)) return value;
  } catch {}
  throw new ApiError(400,"invalid_json","Send a valid game request.");
}

async function profile(db,id,admin) {
  const [player,credits,stats,recent,favorites,links,cosmetics,ledger,privacy,blocks,starter,skins] = await Promise.all([
    getPlayer(db,id),balance(db,id),totals(db,arena,id),history(db,arena,id),
    db.prepare("SELECT fighter_id FROM mini_libraries WHERE player_id=?").bind(id).all(),
    db.prepare("SELECT provider FROM mini_identities WHERE player_id=?").bind(id).all(), inventory(db,id),
    db.prepare("SELECT delta,reason,created_at FROM currency_transactions WHERE player_id=? ORDER BY created_at DESC LIMIT 20").bind(id).all(),
    db.prepare("SELECT discoverable FROM mini_privacy WHERE player_id=?").bind(id).first("discoverable"),
    db.prepare(`SELECT p.display_name AS name,p.discord_id AS id FROM mini_blocks x JOIN players p ON p.discord_id=x.other WHERE x.owner=?`).bind(id).all(),
    db.prepare("SELECT id FROM currency_transactions WHERE id=?").bind(`starter:${id}`).first(),playerSkins(db,id)
  ]);
  return {id,name:player.display_name,fighter:player.character_id,skins,credits,stats,recent,
    avatar:/^\d{17,20}$/.test(id) && /^[\w-]+$/.test(player.avatar ?? "") ? `https://cdn.discordapp.com/avatars/${id}/${player.avatar}.png` : null,
    favorites:favorites.results.map(row=>row.fighter_id),linked:links.results.map(row=>row.provider),cosmetics,
    ledger:ledger.results,discoverable:privacy!==0,blocks:blocks.results,starter:Boolean(starter),admin};
}

async function active(db,id) {
  const [fights,invites,queue] = await Promise.all([
    db.prepare(`SELECT f.id,f.state,f.mode,f.deadline,f.a,p.display_name AS opponent,f.reason
      FROM fights f JOIN players p ON p.discord_id=CASE WHEN f.a=? THEN f.b ELSE f.a END
      WHERE f.guild_id=? AND (f.a=? OR f.b=?) ORDER BY f.created_at DESC LIMIT 35`).bind(id,arena,id,id).all(),
    db.prepare("SELECT id,code,fighter,mode,expires_at AS expires,state FROM mini_invites WHERE owner=? AND state='open' AND expires_at>?")
      .bind(id,Date.now()).all(),
    db.prepare("SELECT mode,expires_at AS expires FROM quick_queue WHERE guild_id=? AND player_id=? AND expires_at>?")
      .bind(arena,id,Date.now()).first()
  ]);
  return {fights:fights.results,invites:invites.results,queue};
}

// Keep the external read bounded even if several monitors poll the same isolate.
let readiness, expiresAt=0;
function armoryReadiness(env) {
  if (Date.now()>=expiresAt) {
    expiresAt=Date.now()+30_000;
    readiness=networkRequest(env,"guest-armory",{player:"system:armory-readiness",rig:"gen2-sam"})
      .then(data=>!!data && typeof data==="object" && !Array.isArray(data)).catch(()=>false);
  }
  return readiness;
}

export async function miniApp(request,env) {
  const url = new URL(request.url);
  const path = url.pathname.slice(base.length);
  const method = request.method;
  const write = method==="POST";
  const development = localEnabled(env,url);
  const preview=env.MINIAPP_GENERATION_II==="1";
  const configured = development || url.protocol==="https:" && env.MINIAPP_PUBLIC_ORIGIN===url.origin;
  if (path==="/config" && method==="GET") return json({
    development,telegram:configured && Boolean(env.TELEGRAM_BOT_TOKEN),
    discord:configured && Boolean(env.MINIAPP_DISCORD_CLIENT_ID && env.MINIAPP_DISCORD_CLIENT_SECRET),
    network,wagers:false,feed:false,networkSignIn:false,botUsername:env.TELEGRAM_BOT_USERNAME ?? null
  });
  if (path==="/armory/health" && method==="GET") {
    const connected=await armoryReadiness(env);
    return json({connected},connected?200:503);
  }
  if (path==="/roster" && method==="GET") return json({fighters:catalog(preview)});
  if (!configured) return json({error:"arcade_setup",message:"Arcade sign-in is awaiting host configuration."},503);
  try {
    if (!["GET","POST"].includes(method)) return json({error:"method_not_allowed"},405);
    if (write && request.headers.get("origin")!==url.origin) {
      throw new ApiError(403,"origin","Reopen the arcade and try again.");
    }
    const db = env.DB.withSession("first-primary");
    const session = await getSession(db,request);
    const body = write ? await bodyOf(request) : {};
    if (path==="/session" && method==="GET" && !session) return json({profile:null});
    if (path==="/auth/discord/callback" && method==="GET") {
      const signed = await completeDiscord(db,env,request,url);
      const headers = new Headers({location:"/arcade/index.html","cache-control":"no-store"});
      headers.append("set-cookie",signed);
      headers.append("set-cookie","guest_list_oauth=; Path=/api/miniapp/auth/discord; HttpOnly; SameSite=Lax; Secure; Max-Age=0");
      return new Response(null,{status:303,headers});
    }
    if (path.startsWith("/auth/") && write) {
      const who = await digest(request.headers.get("cf-connecting-ip") ?? "local");
      await limit(db,`auth:${who}`,20);
      if (path==="/auth/development" && development) return json({signedIn:true},200,{
        "set-cookie":await developmentLogin(db,request,body.player)
      });
      if (path==="/auth/telegram") {
        if (body.link && !session) throw denied();
        return json({signedIn:true},200,{"set-cookie":await telegramLogin(db,env,request,body,body.link ? session.player_id : null)});
      }
      if (path==="/auth/discord") {
        if (body.link && !session) throw denied();
        const data = await beginDiscord(db,env,url,body.link ? session : null);
        return json({authorize:data.url},200,{"set-cookie":
          `guest_list_oauth=${data.state}; Path=/api/miniapp/auth/discord; HttpOnly; SameSite=Lax; Secure; Max-Age=300`});
      }
    }
    if (!session) throw denied();
    const id = session.player_id;
    const admin = (env.MINIAPP_ADMIN_IDS ?? "").split(",").map(x=>x.trim()).includes(id) ||
      development && session.provider==="development" && Boolean(await db.prepare(
        "SELECT subject FROM mini_identities WHERE player_id=? AND provider='development' AND subject='player-one'").bind(id).first());
    if (write) await limit(db,`write:${id}`,45);
    if (path==="/armory/link" && write) {
      if (!/^[a-f0-9]{64}$/.test(body.token) || session.provider==="development") throw new ApiError(400,"link_invalid","Use a Network link code with a verified fighter account.");
      try {await networkRequest(env,"complete-destination-link",{game_key:"guest-list",token:body.token,external_player_id:id});}
      catch {throw new ApiError(409,"link_failed","Check the code, its expiry and your Network connection.");}
      return json({linked:true});
    }
    if (path==="/armory" && !write && familyFor(url.searchParams.get("rig"))) {
      return json(await resolvedAppearance(env,id,url.searchParams.get("rig")));
    }
    if (path==="/session" && !write) return json({profile:await profile(db,id,admin)});
    if (path==="/logout" && write) {
      await db.prepare("DELETE FROM mini_sessions WHERE token_hash=?").bind(session.token_hash).run();
      return json({profile:null},200,{"set-cookie":sessionCookie(request)});
    }
    if (path==="/links/unlink" && write) {
      if (!["telegram","discord"].includes(body.provider) || body.provider===session.provider) {
        throw new ApiError(409,"provider_active","Sign in with your other method before unlinking this one.");
      }
      await unlink(db,session,body.provider);
      return json({profile:await profile(db,id,admin)});
    }
    if (path==="/profile" && write) {
      if (typeof body.name!=="string" || body.name.trim().length<2 || body.name.trim().length>40 ||
          /[\u0000-\u001f\u007f]/.test(body.name)) throw new ApiError(400,"invalid_name","Use a display name of 2 to 40 characters.");
      if (session.provider==="discord" || (await db.prepare("SELECT provider FROM mini_identities WHERE player_id=? AND provider='discord'").bind(id).first())) {
        throw new ApiError(409,"name_managed","Your linked Discord account manages this display name.");
      }
      await db.prepare("UPDATE players SET display_name=?,updated_at=? WHERE discord_id=?").bind(body.name.trim(),Date.now(),id).run();
      return json({profile:await profile(db,id,admin)});
    }
    if (path==="/privacy" && write) {
      await db.prepare("INSERT INTO mini_privacy VALUES (?,?) ON CONFLICT(player_id) DO UPDATE SET discoverable=excluded.discoverable")
        .bind(id,Number(body.discoverable===true)).run();
      return json({profile:await profile(db,id,admin)});
    }
    if (path==="/relationships" && write) {
      if (typeof body.player!=="string" || body.player===id || body.player.startsWith("bot:") || !await getPlayer(db,body.player)) {
        throw new ApiError(404,"player_unavailable","That player is unavailable.");
      }
      if (body.action==="block") await db.prepare("INSERT INTO mini_blocks VALUES (?,?) ON CONFLICT DO NOTHING").bind(id,body.player).run();
      else if (body.action==="unblock") await db.prepare("DELETE FROM mini_blocks WHERE owner=? AND other=?").bind(id,body.player).run();
      else if (body.action==="report" && typeof body.detail==="string" && body.detail.trim().length>=5 && body.detail.length<=500) {
        await limit(db,`report:${id}`,4);
        await db.prepare("INSERT INTO mini_reports VALUES (?,?,?,?,?)").bind(crypto.randomUUID(),id,body.player,body.detail.trim(),Date.now()).run();
      } else throw new ApiError(400,"relationship_invalid","Choose a block or report action.");
      return json({updated:true});
    }
    if (path==="/starter" && write) return json({granted:Boolean(await claimStarter(db,id)),credits:await balance(db,id)});
    if (path==="/fighter" && write) {
      if (typeof body.fighter!=="string" || !await selectCharacter(db,id,body.fighter,preview)) throw new ApiError(400,"invalid_fighter","Choose an available fighter.");
      return json({profile:await profile(db,id,admin)});
    }
    if (path==="/skin" && write) {
      if (typeof body.fighter!=="string" || !await equipSkin(db,id,body.fighter,body.skin,preview)) {
        throw new ApiError(400,"invalid_skin","Choose a skin available for this fighter.");
      }
      return json({profile:await profile(db,id,admin)});
    }
    if (path==="/favorite" && write) {
      if (!catalog(preview).some(f=>f.id===body.fighter && f.selectable)) throw new ApiError(400,"invalid_fighter","Choose an available fighter.");
      if (body.enabled===true) await db.prepare("INSERT INTO mini_libraries VALUES (?,?) ON CONFLICT DO NOTHING").bind(id,body.fighter).run();
      else await db.prepare("DELETE FROM mini_libraries WHERE player_id=? AND fighter_id=?").bind(id,body.fighter).run();
      return json({profile:await profile(db,id,admin)});
    }
    if (path==="/rankings" && !write) return json({rankings:await leaderboard(db,arena,url.searchParams.get("metric") ?? "wins")});
    if (path==="/players" && !write) {
      await limit(db,`player-search:${id}`,30);
      return json({players:await publicPlayers(db,id,url.searchParams.get("q"))});
    }
    if (path==="/active" && !write) return json(await active(db,id));
    if (path==="/queue/leave" && write) {
      await db.prepare("DELETE FROM quick_queue WHERE guild_id=? AND player_id=?").bind(arena,id).run();
      return json({queued:false});
    }
    if (path==="/matches" && write) {
      await limit(db,`match-create:${id}`,10);
      return json(await createMatch(db,await getPlayer(db,id),body,preview));
    }
    if (path==="/invites/resolve" && write) {
      await limit(db,`invite:${id}`,15);
      return json({invite:await previewInvite(db,body.code,id)});
    }
    if (path==="/invites/claim" && write) {
      await limit(db,`invite:${id}`,15);
      return json(await claimInvite(db,body.code,await getPlayer(db,id),preview));
    }
    const invitation = path.match(/^\/invites\/([a-f0-9]{32})\/cancel$/);
    if (invitation && write) {
      await db.prepare("UPDATE mini_invites SET state='cancelled' WHERE id=? AND owner=? AND state='open'").bind(invitation[1],id).run();
      const result = await ownedInvite(db,invitation[1],id);
      if (!result) throw new ApiError(404,"invite_unavailable","This invite is unavailable.");
      return json({invite:result});
    }
    if (path==="/spectate" && !write) {
      const {results} = await db.prepare(`SELECT f.id,a.display_name AS a,b.display_name AS b,f.mode,f.round
        FROM fights f JOIN players a ON a.discord_id=f.a JOIN players b ON b.discord_id=f.b
        LEFT JOIN mini_fights m ON m.fight_id=f.id
        LEFT JOIN tournament_matches tm ON tm.fight_id=f.id LEFT JOIN tournament_brackets tb ON tb.id=tm.bracket_id
        LEFT JOIN mini_tournaments t ON t.event_id=tb.tournament_id
        WHERE f.guild_id=? AND f.state='active' AND (m.public=1 OR t.public=1)
        AND NOT EXISTS(SELECT 1 FROM mini_blocks x WHERE
          (x.owner=? AND x.other IN(f.a,f.b)) OR (x.other=? AND x.owner IN(f.a,f.b)))
        ORDER BY f.created_at DESC LIMIT 25`).bind(arena,id,id).all();
      return json({matches:results});
    }
    const match = path.match(/^\/matches\/([a-f0-9-]{32,90})(\/proof)?$/);
    if (match) {
      const fight = await accessibleFight(db,match[1],id,write);
      if (match[2] && !write) return json(await proofFor(db,fight));
      const view=await (write ? fightAction(db,fight,id,body) : snapshot(db,fight,id));
      await Promise.all(["a","b"].map(async key=>{
        const side=view[key];
        if(side && familyFor(side.character)) side.armory=await matchAppearance(db,env,fight.id,key,side.id,side.character);
      }));
      return json(view);
    }
    if (path==="/tournaments" && !write) return json({events:await eventList(db,id)});
    if (path==="/tournaments" && write) return json(await createTournament(db,id,body,admin));
    if (path==="/tournaments/code" && write) {
      await limit(db,`invite:${id}`,15);
      return json(await openEventCode(db,body.code,id));
    }
    const tournament = path.match(/^\/tournaments\/([a-f0-9]{32})$/);
    if (tournament) return json(await (write ? manageEvent(db,tournament[1],id,body,admin) : eventDetails(db,tournament[1],id,admin)));
    if (path==="/sponsors" && !write) {
      const {results} = await db.prepare("SELECT player_id AS id,name FROM mini_sponsors ORDER BY name LIMIT 40").all();
      return json({sponsors:results});
    }
    if (path==="/sponsors" && write) {
      if (!admin) throw new ApiError(403,"admin_required","An arcade administrator must approve sponsorships.");
      if (typeof body.player!=="string" || !await getPlayer(db,body.player) || typeof body.name!=="string" ||
          !body.name.trim() || body.name.length>80) throw new ApiError(400,"sponsor_invalid","Select a verified player and provide a sponsor name.");
      await db.batch([
        db.prepare("INSERT INTO mini_sponsors VALUES (?,?,?,?) ON CONFLICT(player_id) DO UPDATE SET name=excluded.name,approved_by=excluded.approved_by,approved_at=excluded.approved_at")
          .bind(body.player,body.name.trim(),id,Date.now()),
        audit(db,arena,id,"miniapp.sponsor_approved",{player:body.player})
      ]);
      return json({approved:true});
    }
    throw new ApiError(404,"route_missing","This arcade action is unavailable.");
  } catch (error) {
    if (path==="/auth/discord/callback" && method==="GET") {
      return Response.redirect(url.origin+"/arcade/index.html?auth=retry",303);
    }
    if (error instanceof ApiError) return json({error:error.code,message:error.message},error.status);
    if (error instanceof RangeError) return json({error:"invalid_request",message:error.message},400);
    console.error(JSON.stringify({event:"miniapp_request_failed",path, type:error?.name}));
    return json({error:"arcade_unavailable",message:"The arcade couldn't complete that action. Try again."},500);
  }
}

export async function expireMiniApp(db) {
  const now = Date.now();
  await db.batch([
    db.prepare("DELETE FROM mini_sessions WHERE expires_at<=?").bind(now),
    db.prepare("DELETE FROM mini_auth_proofs WHERE expires_at<=?").bind(now),
    db.prepare("DELETE FROM mini_oauth WHERE expires_at<=?").bind(now),
    db.prepare("DELETE FROM mini_limits WHERE expires_at<=?").bind(now),
    db.prepare("DELETE FROM mini_queue_requests WHERE expires_at<=?").bind(now)
  ]);
}
