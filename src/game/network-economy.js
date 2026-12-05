const subjectId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function networkEconomyConfig(env) {
  if (env.NETWORK_ECONOMY_ENABLED !== "true" ||
      typeof env.NETWORK_ECONOMY_KEY !== "string" || env.NETWORK_ECONOMY_KEY.length < 32) return null;
  const cutoff = Date.parse(env.NETWORK_ECONOMY_CUTOVER_AT ?? "");
  try {
    const url = new URL(env.NETWORK_ECONOMY_URL);
    return Number.isFinite(cutoff) && url.protocol === "https:" && !url.username && !url.password &&
      url.pathname.endsWith("/functions/v1/economy-gateway") && !url.search && !url.hash
      ? { url: url.href, cutoff, key: env.NETWORK_ECONOMY_KEY } : null;
  } catch { return null; }
}

async function submit(config, player, action, payload, fetcher = fetch) {
  if (!subjectId.test(player)) return { status: 400, data: { error: "invalid_network_subject" } };
  try {
    const response = await fetcher(config.url, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { "content-type": "application/json", "x-crashout-economy-key": config.key },
      body: JSON.stringify({ ...payload, experience: "guest-list", player, action }),
    });
    return { status: response.status, data: await response.json() };
  } catch {
    return { status: 503, data: { error: "economy_temporarily_unavailable" } };
  }
}

// Accept the Discord identity from a verified interaction, never a user-entered account ID.
export async function readNetworkEntitlements(db, env, discordId, fetcher = fetch) {
  const config = networkEconomyConfig(env);
  if (!config) return { status: 503, data: { error: "economy_not_configured" } };
  const account = await db.prepare("SELECT network_subject FROM network_economy_subjects WHERE discord_id=?")
    .bind(discordId).first();
  return account ? submit(config, account.network_subject, "snapshot", {}, fetcher)
    : { status: 404, data: { error: "unlinked_account" } };
}

export async function syncNetworkEconomy(db, env, now = Date.now(), fetcher = fetch) {
  const config = networkEconomyConfig(env);
  if (!config || config.cutoff > now) return;
  // Read finalized state as persisted by the combat engine. Legacy wager settlement stays isolated.
  await db.prepare(`INSERT OR IGNORE INTO network_economy_outbox(fight_id,network_subject,mode,outcome,occurred_at,next_at)
    SELECT f.id,s.network_subject,f.mode,
      CASE WHEN f.winner IS NULL THEN 'draw' WHEN f.winner=s.discord_id THEN 'win' ELSE 'loss' END,
      f.finished_at,?
    FROM fights f JOIN network_economy_subjects s ON s.discord_id IN (f.a,f.b)
    WHERE f.state='finished' AND f.wager=0 AND f.finished_at BETWEEN ? AND ?
      AND EXISTS (SELECT 1 FROM fight_rounds r WHERE r.fight_id=f.id)
      AND NOT EXISTS (SELECT 1 FROM network_economy_outbox o WHERE o.fight_id=f.id AND o.network_subject=s.network_subject)
    ORDER BY f.finished_at,f.id LIMIT 40`).bind(now, Math.max(config.cutoff, now-23*60*60*1000), now).run();

  await db.prepare("UPDATE network_economy_outbox SET state='review' WHERE state='pending' AND occurred_at<?")
    .bind(now-23*60*60*1000).run();

  // Lease a batch atomically so two overlapping cron invocations cannot deliver the same row at once.
  const { results } = await db.prepare(`UPDATE network_economy_outbox SET attempts=attempts+1,next_at=?
    WHERE (fight_id,network_subject) IN (
      SELECT fight_id,network_subject FROM network_economy_outbox
      WHERE state='pending' AND next_at<=? ORDER BY next_at,fight_id,network_subject LIMIT 12)
    RETURNING *`).bind(now+60_000,now).all();

  await Promise.all(results.map(async row => {
    const event = {
      code: "match_completed", reference: row.fight_id, occurred_at: new Date(row.occurred_at).toISOString(),
      context: { match_id: row.fight_id, outcome: row.outcome, mode: row.mode },
    };
    const result = await submit(config, row.network_subject, "event", { event }, fetcher);
    if (result.status === 200 && result.data?.ok === true) {
      await db.prepare("UPDATE network_economy_outbox SET state='sent' WHERE fight_id=? AND network_subject=?")
        .bind(row.fight_id,row.network_subject).run();
    } else if (result.status < 500 && ![404,429].includes(result.status)) {
      await db.prepare("UPDATE network_economy_outbox SET state='review' WHERE fight_id=? AND network_subject=?")
        .bind(row.fight_id,row.network_subject).run();
    } else {
      const next = now+Math.min(300_000,2000*2**Math.min(row.attempts,8));
      await db.prepare("UPDATE network_economy_outbox SET next_at=? WHERE fight_id=? AND network_subject=?")
        .bind(next,row.fight_id,row.network_subject).run();
    }
  }));
}
