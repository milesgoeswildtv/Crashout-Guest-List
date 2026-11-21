import test from "node:test";
import assert from "node:assert/strict";
import { simulateFight, createFighter } from "../src/engine/combat.js";
import { getTheme, themeKeys } from "../src/themes/index.js";

test("all three theme packs are registered", () => {
  assert.deepEqual([...themeKeys].sort(), ["bad-girls-club", "street", "underground"]);
});
test("fighter attributes are bounded", () => {
  const fighter = createFighter({ hp: 500, strength: 99, defense: -5, speed: 3 });
  assert.equal(fighter.hp, 100);
  assert.equal(fighter.strength, 20);
  assert.equal(fighter.defense, 5);
  assert.equal(fighter.speed, 5);
});
test("fight resolves, narrates and never returns negative HP", () => {
  let seed = 0;
  const random = () => ((seed++ * 9301 + 49297) % 233280) / 233280;
  const result = simulateFight(
    { id: "a", name: "Alpha" }, { id: "b", name: "Beta" },
    { random, theme: getTheme("underground") }
  );
  assert.ok(["a", "b"].includes(result.winner.id));
  assert.ok(result.log.length > 0);
  assert.ok(result.remainingHp.a >= 0 && result.remainingHp.b >= 0);
  assert.ok(result.turns <= 40);
  assert.notEqual(result.winner.id, result.loser.id);
});
test("all themes provide complete combat narration", () => {
  for (const key of themeKeys) {
    const result = simulateFight(
      { id: "x", name: "One" }, { id: "y", name: "Two" },
      { theme: getTheme(key), random: () => 0.42 }
    );
    assert.ok(result.log[0].length > 0);
    assert.ok(result.log.at(-1).length > 0);
  }
});
