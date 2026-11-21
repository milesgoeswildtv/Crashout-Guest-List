import { positions, resolveExchange } from "../engine/combat.js";

const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
const decode = value => Uint8Array.from(value.match(/../g), b => Number.parseInt(b, 16));

export async function commitment(seed) {
  if (!/^[0-9a-f]{64}$/.test(seed)) throw new RangeError("Invalid seed");
  return hex(await crypto.subtle.digest("SHA-256", decode(seed)));
}

export async function newProof() {
  const seed = hex(crypto.getRandomValues(new Uint8Array(32)));
  return { seed, commitment: await commitment(seed) };
}

export async function automatedPicks(fight, round) {
  const key = await crypto.subtle.importKey("raw", decode(fight.secret_seed),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  async function pick(slot) {
    for (let counter = 0; ; counter++) {
      const context = JSON.stringify(["crashout-auto-v1", fight.id, fight.a, fight.b, round, slot, counter]);
      const bytes = new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(context)));
      const value = bytes.find(byte => byte < 255);
      if (value !== undefined) return positions[value % positions.length];
    }
  }
  const [a,b] = await Promise.all([pick("a"), pick("b")]);
  return { a,b };
}

export async function verifyProof(fight, rounds) {
  if (fight.mode !== "automated" || !fight.secret_seed || await commitment(fight.secret_seed) !== fight.commitment) return false;
  const rules = JSON.parse(fight.rules);
  let hp = { a: rules.startingHealth, b: rules.startingHealth };
  let last;
  for (const [index, row] of rounds.entries()) {
    if (row.round !== index + 1 || last?.reason) return false;
    const picks = await automatedPicks(fight, row.round);
    last = resolveExchange(hp, picks, row.round, rules);
    hp = last.hp;
    if (picks.a !== row.pick_a || picks.b !== row.pick_b
      || last.damage.a !== row.damage_a || last.damage.b !== row.damage_b
      || hp.a !== row.hp_a || hp.b !== row.hp_b || last.reason !== row.result
      || (last.winner ? fight[last.winner] : null) !== row.winner) return false;
  }
  if (fight.hp_a !== hp.a || fight.hp_b !== hp.b || fight.round !== rounds.length + 1) return false;
  if (fight.state === "finished") {
    return Boolean(last?.reason) && last.reason === fight.reason
      && (last.winner ? fight[last.winner] : null) === fight.winner;
  }
  return ["declined", "cancelled"].includes(fight.state) && !last?.reason && !fight.winner;
}
