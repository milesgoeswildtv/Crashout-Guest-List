
const enc = new TextEncoder();
const minute = 60_000;
const cookie = "guest_list_session";
const hex = bytes => [...new Uint8Array(bytes)].map(x=>x.toString(16).padStart(2,"0")).join("");
export const digest = async value => hex(await crypto.subtle.digest("SHA-256",enc.encode(value)));
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export const loopback = url => ["localhost","127.0.0.1","[::1]"].includes(url.hostname);
export const localEnabled = (env,url) => env.MINIAPP_DEVELOPMENT==="1" && loopback(url);

export class ApiError extends Error {
  constructor(status,code,message) {
    super(message);
    Object.assign(this,{status,code});
  }
}

export async function checkTelegram(raw,token,now = Date.now()) {
  if (typeof raw!=="string" || raw.length>10000) throw new ApiError(401,"telegram_invalid","Open the Mini App from your Telegram bot.");
  const params = new URLSearchParams(raw);
  const keys = Array.from(params.keys());
  if (new Set(keys).size!==keys.length) throw new ApiError(401,"telegram_invalid","Telegram sent a duplicate field.");
  const hash = params.get("hash");
  const date = Number(params.get("auth_date"))*1000;
  if (!/^[a-f0-9]{64}$/.test(hash ?? "") || !Number.isFinite(date) || date<now-5*minute || date>now+30_000) {
    throw new ApiError(401,"telegram_expired","Reopen the Mini App from Telegram for a fresh sign-in.");
  }
  params.delete("hash");
  params.sort();
  const hmac = {name:"HMAC",hash:"SHA-256"};
  const salt = await crypto.subtle.importKey("raw",enc.encode("WebAppData"),hmac,false,["sign"]);
  const secret = await crypto.subtle.sign("HMAC",salt,enc.encode(token));
  const key = await crypto.subtle.importKey("raw",secret,hmac,false,["verify"]);
  const expected = Uint8Array.from(hash.match(/../g),b=>Number.parseInt(b,16));
  const valid = await crypto.subtle.verify("HMAC",key,expected,enc.encode([...params].map(pair=>pair.join("=")).join("\n")));
  let user;
  try { user = JSON.parse(params.get("user")); } catch {}
  if (!valid || !Number.isSafeInteger(user?.id) || user.id<1) {
    throw new ApiError(401,"telegram_invalid","Telegram could not verify this sign-in.");
  }
  return { subject:String(user.id), name:[user.first_name,user.last_name].filter(Boolean).join(" ").slice(0,72) || "Telegram fighter", hash };
}

export async function limit(db,key,max,now=Date.now()) {
  const expires = (Math.floor(now/minute)+1)*minute;
  const row = await db.prepare(`INSERT INTO mini_limits VALUES (?,1,?)
    ON CONFLICT(bucket) DO UPDATE SET attempts=CASE WHEN expires_at> ? THEN attempts+1 ELSE 1 END,expires_at=excluded.expires_at
    RETURNING attempts`).bind(key,expires,now).first();
  if (row.attempts>max) throw new ApiError(429,"rate_limited","Too many requests. Wait a minute and try again.");
}

function cookieValue(request,name) {
  return request.headers.get("cookie")?.split(/; */).find(item=>item.startsWith(name+"="))?.slice(name.length+1);
}

export function sessionCookie(request,token="",age=0) {
  const secure = new URL(request.url).protocol==="https:" ? "; Secure" : "";
  return `${cookie}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure}`;
}

export async function getSession(db,request) {
  const token = cookieValue(request,cookie);
  if (!/^[a-f0-9]{64}$/.test(token ?? "")) return null;
  return db.prepare(`SELECT s.* FROM mini_sessions s JOIN mini_identities i ON i.player_id=s.player_id AND i.provider=s.provider
    JOIN players p ON p.discord_id=s.player_id AND p.moderated=0
    WHERE s.token_hash=? AND s.expires_at>?`).bind(await digest(token),Date.now()).first();
}

export async function newSession(db,request,player,provider) {
  const token = random();
  const prior = cookieValue(request,cookie);
  const maxAge = 4*60*60;
  const statements = [db.prepare("INSERT INTO mini_sessions VALUES (?,?,?,?)")
    .bind(await digest(token),player,provider,Date.now()+maxAge*1000)];
  if (prior) statements.push(db.prepare("DELETE FROM mini_sessions WHERE token_hash=?").bind(await digest(prior)));
  await db.batch(statements);
  return sessionCookie(request,token,maxAge);
}

async function identity(db,provider,subject,name,target) {
  const found = await db.prepare("SELECT player_id FROM mini_identities WHERE provider=? AND subject=?").bind(provider,subject).first();
  if (found) {
    if (target && found.player_id!==target) throw new ApiError(409,"account_conflict","This login belongs to another fighter account. Sign in to that account separately.");
    return found.player_id;
  }
  const player = provider==="discord" ? subject : target ?? `mini:${crypto.randomUUID()}`;
  if (provider==="discord" && target && target!==subject) {
    throw new ApiError(409,"account_conflict","Open your Discord-backed account first. An existing fighter account can’t be merged.");
  }
  if (!target) {
    // Provision both legacy-compatible records and the unique provider link in one D1 transaction.
    const now = Date.now();
    await db.batch([
      db.prepare(`INSERT INTO fighters(discord_id,username,fighter_name)
        SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM mini_identities WHERE provider=? AND subject=?)
        ON CONFLICT DO NOTHING`).bind(player,name,name.slice(0,24),provider,subject),
      db.prepare(`INSERT INTO players(discord_id,display_name,updated_at)
        SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM mini_identities WHERE provider=? AND subject=?)
        ON CONFLICT DO NOTHING`).bind(player,name,now,provider,subject),
      db.prepare("INSERT INTO mini_identities VALUES (?,?,?,?) ON CONFLICT DO NOTHING").bind(provider,subject,player,now)
    ]);
  } else {
    await db.prepare("INSERT INTO mini_identities VALUES (?,?,?,?) ON CONFLICT DO NOTHING")
      .bind(provider,subject,player,Date.now()).run();
  }
  const resolved = await db.prepare("SELECT player_id FROM mini_identities WHERE provider=? AND subject=?").bind(provider,subject).first();
  if (!resolved || target && resolved.player_id!==target) throw new ApiError(409,"account_conflict","This provider is already linked to a fighter account.");
  return resolved.player_id;
}

export async function telegramLogin(db,env,request,body,linkPlayer) {
  if (!env.TELEGRAM_BOT_TOKEN) throw new ApiError(503,"telegram_setup","Telegram sign-in is waiting for bot configuration.");
  const data = await checkTelegram(body.initData,env.TELEGRAM_BOT_TOKEN);
  const consumed = await db.prepare("INSERT INTO mini_auth_proofs VALUES (?,?) ON CONFLICT DO NOTHING RETURNING token_hash")
    .bind(data.hash,Date.now()+6*minute).first();
  if (!consumed) throw new ApiError(409,"telegram_replay","This Telegram sign-in was already used. Reopen the Mini App.");
  const player = await identity(db,"telegram",data.subject,data.name,linkPlayer);
  return newSession(db,request,player,"telegram");
}

export async function developmentLogin(db,request,label) {
  if (!["player-one","player-two","player-three"].includes(label)) throw new ApiError(400,"fixture_invalid","Choose a local test player.");
  const id = await identity(db,"development",label,label==="player-one" ? "Samoxic" : label==="player-two" ? "Ringside Riot" : "Third Seat");
  return newSession(db,request,id,"development");
}

export async function beginDiscord(db,env,url,session) {
  if (!env.MINIAPP_DISCORD_CLIENT_ID || !env.MINIAPP_DISCORD_CLIENT_SECRET ||
      env.MINIAPP_PUBLIC_ORIGIN!==url.origin) {
    throw new ApiError(503,"discord_setup","Discord sign-in is waiting for OAuth configuration.");
  }
  const state = random(), verifier = random();
  await db.prepare("INSERT INTO mini_oauth VALUES (?,?,?,?)")
    .bind(await digest(state),verifier,session?.player_id ?? null,Date.now()+5*minute).run();
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256",enc.encode(verifier)));
  const challenge = btoa(String.fromCharCode(...bytes)).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
  const query = new URLSearchParams({client_id:env.MINIAPP_DISCORD_CLIENT_ID,response_type:"code",
    redirect_uri:url.origin+"/api/miniapp/auth/discord/callback",scope:"identify",state,
    code_challenge:challenge,code_challenge_method:"S256"});
  return {url:"https://discord.com/oauth2/authorize?"+query, state};
}

export async function completeDiscord(db,env,request,url) {
  if (!env.MINIAPP_DISCORD_CLIENT_ID || !env.MINIAPP_DISCORD_CLIENT_SECRET || env.MINIAPP_PUBLIC_ORIGIN!==url.origin) {
    throw new ApiError(503,"discord_setup","Discord sign-in is waiting for OAuth configuration.");
  }
  const state = url.searchParams.get("state");
  if (!state || cookieValue(request,"guest_list_oauth")!==state || !url.searchParams.get("code")) {
    throw new ApiError(401,"oauth_state","Restart sign-in from the arcade.");
  }
  const pending = await db.prepare("DELETE FROM mini_oauth WHERE state_hash=? AND expires_at>? RETURNING *")
    .bind(await digest(state),Date.now()).first();
  const session = await getSession(db,request);
  if (!pending || pending.link_player && session?.player_id!==pending.link_player) {
    throw new ApiError(401,"oauth_state","Restart sign-in from the arcade.");
  }
  const token = await fetch("https://discord.com/api/v10/oauth2/token",{
    method:"POST",body:new URLSearchParams({client_id:env.MINIAPP_DISCORD_CLIENT_ID,client_secret:env.MINIAPP_DISCORD_CLIENT_SECRET,
      grant_type:"authorization_code",code:url.searchParams.get("code"),
      redirect_uri:url.origin+"/api/miniapp/auth/discord/callback",code_verifier:pending.verifier}),
    signal:AbortSignal.timeout(8000)
  });
  if (!token.ok) throw new ApiError(401,"oauth_denied","Discord couldn't complete sign-in. Restart from the arcade.");
  const data = await token.json();
  const account = await fetch("https://discord.com/api/v10/users/@me",{
    headers:{authorization:`Bearer ${data.access_token}`},signal:AbortSignal.timeout(8000)
  });
  if (!account.ok) throw new ApiError(401,"oauth_denied","Discord couldn't verify that account.");
  const user = await account.json();
  if (!/^\d{17,20}$/.test(user.id ?? "")) throw new ApiError(401,"oauth_denied","Discord couldn't verify that account.");
  const player = await identity(db,"discord",user.id,user.global_name ?? user.username,pending.link_player);
  return newSession(db,request,player,"discord");
}

export async function unlink(db,session,provider) {
  const result = await db.prepare(`DELETE FROM mini_identities WHERE player_id=? AND provider=?
    AND EXISTS(SELECT 1 FROM mini_identities WHERE player_id=? AND provider<>?) RETURNING provider`)
    .bind(session.player_id,provider,session.player_id,provider).first();
  if (!result) throw new ApiError(409,"last_login","Keep at least one verified sign-in method.");
  await db.prepare("DELETE FROM mini_sessions WHERE player_id=? AND provider=?").bind(session.player_id,provider).run();
}
