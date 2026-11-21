const clamp = (n, min, max) => Math.max(min, Math.min(max, n));

export function createFighter(overrides = {}) {
  return {
    id: overrides.id ?? "fighter",
    name: overrides.name ?? "Unknown",
    hp: clamp(overrides.hp ?? 100, 1, 100),
    strength: clamp(overrides.strength ?? 10, 5, 20),
    defense: clamp(overrides.defense ?? 8, 5, 20),
    speed: clamp(overrides.speed ?? 10, 5, 20),
    ...overrides
  };
}

export function simulateFight(firstInput, secondInput, options = {}) {
  const random = options.random ?? Math.random;
  const theme = options.theme ?? {
    name: "Underground",
    moves: ["Heavy hands", "Body shot", "Dirty clinch", "Counter"],
    opening: (a, b) => `${a.name} and ${b.name} step into the room. No backing out now.`,
    hit: (a, b, move, damage) => `${a.name} lands ${move.toLowerCase()} on ${b.name} for ${damage} damage.`,
    dodge: (a, b) => `${b.name} slips the attack from ${a.name}.`,
    finish: (a, b) => `${a.name} puts ${b.name} down.`
  };

  const fighters = [createFighter(firstInput), createFighter(secondInput)];
  const log = [theme.opening(fighters[0], fighters[1])];
  let turn = 0;

  while (fighters[0].hp > 0 && fighters[1].hp > 0 && turn < 40) {
    const order = fighters[0].speed === fighters[1].speed
      ? (random() < 0.5 ? [0, 1] : [1, 0])
      : (fighters[0].speed > fighters[1].speed ? [0, 1] : [1, 0]);

    for (const attackerIndex of order) {
      const attacker = fighters[attackerIndex];
      const defender = fighters[1 - attackerIndex];
      if (attacker.hp <= 0 || defender.hp <= 0) continue;

      const move = theme.moves[Math.floor(random() * theme.moves.length)];
      if (random() < 0.10 + defender.speed * 0.006) {
        log.push(theme.dodge(attacker, defender));
        continue;
      }
      const critical = random() < 0.08;
      const raw = attacker.strength * (0.75 + random() * 0.7);
      const damage = Math.max(1, Math.round(raw - defender.defense * 0.35) * (critical ? 2 : 1));
      defender.hp = Math.max(0, defender.hp - damage);
      log.push(theme.hit(attacker, defender, critical ? `CRITICAL ${move}` : move, damage));
    }
    turn++;
  }

  const winner = fighters[0].hp > 0 ? fighters[0] : fighters[1];
  const loser = winner.id === fighters[0].id ? fighters[1] : fighters[0];
  if (winner.hp <= 0 || loser.hp <= 0) log.push(theme.finish(winner, loser));
  else {
    const survivor = fighters[0].hp === fighters[1].hp
      ? (fighters[0].hp >= fighters[1].hp ? fighters[0] : fighters[1])
      : (fighters[0].hp > fighters[1].hp ? fighters[0] : fighters[1]);
    log.push(theme.finish(survivor, survivor.id === fighters[0].id ? fighters[1] : fighters[0]));
  }
  return {
    winner: winner.id === loser.id ? fighters[0] : winner,
    loser: winner.id === loser.id ? fighters[1] : loser,
    turns: turn,
    log,
    remainingHp: { [fighters[0].id]: fighters[0].hp, [fighters[1].id]: fighters[1].hp }
  };
}
