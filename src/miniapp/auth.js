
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

export async function getSession(db,request,development = false) {
  const token = cookieValue(request,cookie);
  if (!/^[a-f0-9]{64}$/.test(token ?? "")) return null;
  return db.prepare(`SELECT s.* FROM mini_sessions s
    JOIN players p ON p.discord_id=s.player_id AND p.moderated=0
    WHERE s.token_hash=? AND s.expires_at>? AND (
      EXISTS(SELECT 1 FROM mini_identities i WHERE i.player_id=s.player_id AND i.provider=s.provider AND i.provider='development' AND ?=1) OR
      s.provider='network' AND EXISTS(SELECT 1 FROM mini_network_accounts n WHERE n.player_id=s.player_id)
    )`).bind(await digest(token),Date.now(),development ? 1 : 0).first();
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

export async function developmentLogin(db,request,label) {
  if (!["player-one","player-two","player-three"].includes(label)) throw new ApiError(400,"fixture_invalid","Choose a local test player.");
  const id = await identity(db,"development",label,label==="player-one" ? "Samoxic" : label==="player-two" ? "Ringside Riot" : "Third Seat");
  return newSession(db,request,id,"development");
}
