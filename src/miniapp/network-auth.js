import { createRemoteJWKSet, jwtVerify } from "jose";
import { ApiError, digest, newSession } from "./auth.js";

const issuer = "https://qcmfnkuyinhfdxnuvneb.supabase.co/auth/v1";
const keys = createRemoteJWKSet(new URL(issuer + "/.well-known/jwks.json"), { timeoutDuration: 5000 });
const callback = "/api/miniapp/auth/network/callback";
const flowCookie = "guest_list_network_state";
const uuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const encoder = new TextEncoder();
const base64url = value => btoa(String.fromCharCode(...value)).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
const opaque = () => base64url(crypto.getRandomValues(new Uint8Array(32)));

export function networkEnabled(env, url) {
  return url.protocol === "https:" && env.MINIAPP_PUBLIC_ORIGIN === url.origin &&
    Boolean(env.NETWORK_OIDC_CLIENT_ID && env.NETWORK_OIDC_CLIENT_SECRET);
}

export function networkFlowCookie(state = "", seconds = 0) {
  return `${flowCookie}=${state}; Path=/api/miniapp/auth/network; HttpOnly; Secure; SameSite=Lax; Max-Age=${seconds}`;
}

export async function beginNetworkSignIn(db, env, url) {
  if (!networkEnabled(env, url)) throw new ApiError(503, "network_setup", "CrashØut Network sign-in is awaiting setup.");
  const state = opaque();
  const verifier = opaque();
  const nonce = opaque();
  await db.prepare("INSERT INTO mini_network_oauth VALUES (?,?,?,?)")
    .bind(await digest(state), verifier, nonce, Date.now() + 5 * 60_000).run();

  const authorize = new URL(issuer + "/oauth/authorize");
  authorize.search = new URLSearchParams({
    response_type: "code", client_id: env.NETWORK_OIDC_CLIENT_ID,
    redirect_uri: url.origin + callback, scope: "openid profile", state, nonce,
    code_challenge: base64url(new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(verifier)))),
    code_challenge_method: "S256",
  }).toString();
  return { authorize: authorize.href, state };
}

export async function completeNetworkSignIn(db, env, request, url) {
  const denied = () => new ApiError(401, "network_denied", "Restart sign-in from the arcade.");
  if (!networkEnabled(env, url)) throw denied();

  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const cookie = request.headers.get("cookie")?.split(/; */).find(value => value.startsWith(flowCookie + "="));
  if (!state || !/^[\w-]{43}$/.test(state) || cookie !== flowCookie + "=" + state || !code || code.length > 1024) {
    throw denied();
  }
  const pending = await db.prepare("DELETE FROM mini_network_oauth WHERE state_hash=? AND expires_at>? RETURNING verifier,nonce")
    .bind(await digest(state), Date.now()).first();
  if (!pending) throw denied();

  const token = await fetch(issuer + "/oauth/token", {
    method: "POST",
    headers: { authorization: "Basic " + btoa(`${env.NETWORK_OIDC_CLIENT_ID}:${env.NETWORK_OIDC_CLIENT_SECRET}`) },
    body: new URLSearchParams({
      grant_type: "authorization_code", code, redirect_uri: url.origin + callback, code_verifier: pending.verifier,
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!token.ok) throw denied();
  const { id_token: idToken } = await token.json();
  if (typeof idToken !== "string" || idToken.length > 12000) throw denied();

  const { payload } = await jwtVerify(idToken, keys, {
    issuer, audience: env.NETWORK_OIDC_CLIENT_ID, algorithms: ["ES256", "RS256"], maxTokenAge: "10m",
  }).catch(() => { throw denied(); });
  if (payload.nonce !== pending.nonce || typeof payload.sub !== "string" || !uuid.test(payload.sub)) throw denied();

  const player = "network:" + payload.sub.toLowerCase();
  const name = typeof payload.name === "string"
    ? payload.name.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 40) || "Network fighter"
    : "Network fighter";
  await db.batch([
    db.prepare("INSERT INTO fighters(discord_id,username,fighter_name) VALUES (?,?,?) ON CONFLICT DO NOTHING")
      .bind(player, name, name.slice(0, 24)),
    db.prepare("INSERT INTO players(discord_id,display_name,updated_at) VALUES (?,?,?) ON CONFLICT DO NOTHING")
      .bind(player, name, Date.now()),
    db.prepare("INSERT INTO mini_network_accounts(subject,player_id) VALUES (?,?) ON CONFLICT DO NOTHING")
      .bind(payload.sub, player),
  ]);
  const account = await db.prepare("SELECT player_id FROM mini_network_accounts WHERE subject=?").bind(payload.sub).first();
  if (!account) throw denied();
  return newSession(db, request, account.player_id, "network");
}
