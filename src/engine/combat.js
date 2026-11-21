export const positions = Object.freeze(["HIGH", "MID", "LOW"]);

export const defaultRules = Object.freeze({
  version: 1,
  startingHealth: 100,
  winningDamage: 50,
  losingDamage: 25,
  maxRounds: 12,
  turnMs: 120_000,
  challengeMs: 600_000,
  tiePolicy: "draw",
  timeoutPolicy: "forfeit"
});

// Each value identifies the player who deals winning damage.
export const matchup = Object.freeze({
  HIGH: Object.freeze({ HIGH: null, MID: "b", LOW: "a" }),
  MID: Object.freeze({ HIGH: "a", MID: null, LOW: "b" }),
  LOW: Object.freeze({ HIGH: "b", MID: "a", LOW: null })
});

export function resolveExchange(health, picks, round, rules = defaultRules) {
  if (!positions.includes(picks.a) || !positions.includes(picks.b)) {
    throw new RangeError("Invalid combat position");
  }
  const edge = matchup[picks.a][picks.b];
  const damage = {
    a: edge ? (edge === "a" ? rules.winningDamage : rules.losingDamage) : 0,
    b: edge ? (edge === "b" ? rules.winningDamage : rules.losingDamage) : 0
  };
  const hp = { a: Math.max(0, health.a - damage.b), b: Math.max(0, health.b - damage.a) };
  let reason = null;
  let winner = null;
  if (hp.a === 0 && hp.b === 0) {
    reason = "simultaneous_knockout";
    if (rules.tiePolicy === "round_winner") winner = edge;
  } else if (hp.a === 0 || hp.b === 0) {
    reason = "knockout";
    winner = hp.a > hp.b ? "a" : "b";
  } else if (round >= rules.maxRounds) {
    winner = hp.a === hp.b ? null : hp.a > hp.b ? "a" : "b";
    reason = winner ? "decision" : "draw";
  }
  return { damage, hp, reason, winner };
}

export function resolveTimeout(fight, rules) {
  if (rules.timeoutPolicy === "forfeit" && Boolean(fight.pick_a) !== Boolean(fight.pick_b)) {
    return { reason: "forfeit", winner: fight.pick_a ? fight.a : fight.b };
  }
  return { reason: "timeout", winner: null };
}
