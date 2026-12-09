import registry from "../../assets/signature-armory.json" with { type: "json" };
const byRig = new Map(registry.map((row) => [row.rig_id, row]));
export const familyFor = (rig) => byRig.get(rig);

export async function networkRequest(env, route, payload) {
  if (!env.ARMORY_FUNCTIONS_URL || !env.GUEST_LIST_ADAPTER_KEY)
    throw new Error("Network adapter unavailable");
  const url = new URL(route, env.ARMORY_FUNCTIONS_URL.replace(/\/?$/, "/"));
  if (url.protocol !== "https:")
    throw new Error("Network adapter requires HTTPS");
  const response = await fetch(url, {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(1800),
    headers: {
      "content-type": "application/json",
      "x-crashout-adapter-key": env.GUEST_LIST_ADAPTER_KEY,
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error("Network request declined");
  return response.json();
}

export async function resolvedAppearance(env, player, rig) {
  if (!familyFor(rig) || player.startsWith("bot:")) return {};
  try {
    return await networkRequest(env, "guest-armory", { player, rig });
  } catch {
    return {};
  }
}

export async function matchAppearance(db, env, fight, side, player, rig) {
  if (
    !env.ARMORY_FUNCTIONS_URL ||
    !env.GUEST_LIST_ADAPTER_KEY ||
    player.startsWith("bot:")
  )
    return {};
  const read = () =>
    db
      .prepare(
        "SELECT appearance FROM match_armory WHERE fight_id=? AND side=?",
      )
      .bind(fight, side)
      .first("appearance");
  const saved = await read();
  if (saved) return JSON.parse(saved);
  try {
    const appearance = await networkRequest(env, "guest-armory", {
      player,
      rig,
    });
    await db
      .prepare("INSERT INTO match_armory VALUES (?,?,?) ON CONFLICT DO NOTHING")
      .bind(fight, side, JSON.stringify(appearance))
      .run();
    return JSON.parse(await read());
  } catch {
    return {};
  }
}
