import test from "node:test";
import assert from "node:assert/strict";
import { simulateFight } from "../src/engine/combat.js";
import { getTheme, themeKeys } from "../src/themes/index.js";

test("all three theme packs are registered", () => {
  assert.deepEqual(themeKeys.sort(), ["bad-girls-club", "street", "underground"]);
});
test("fight resolves, records narration and never returns negative HP", () => {
  let seed = 0;
  const random = () => ((seed++ * 9301 + 49297) % 233280) / 233280;
  const result = simulateFight(
    { id: "a", name: "Alpha" },
    { id: "b", name: "Beta" },
    { random, theme: getTheme("underground") }
  );
  assert.ok(["a", "b"].includes(result.winner.id));
  assert.ok(result.log.length > 0);
  assert.ok(result.remainingHp.a >= 0 && result.remainingHp.b >= 0);
  assert.ok(result.turns <= 40);
});
