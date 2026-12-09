import test from "node:test";
import assert from "node:assert/strict";
import { familyFor, resolvedAppearance } from "../src/game/armory.js";
import { rosterFor, character } from "../src/game/characters.js";
import { catalog } from "../src/miniapp/arena.js";

test("each Generation II fighter has exactly one stable render-only signature family", () => {
  const weapons = [
    "samoxic_lighter",
    "kasshole_gloves",
    "3eys_dual_switchblades",
    "andu_pocket_watch",
    "greatlegs_footwear",
    "highsmokezz_censer",
    "john_wick_money_gun",
    "leda_bunny_gauntlets",
    "noah_buddy_cards",
    "squeaky_venom_whip",
    "taytrash_baseball_bat",
    "wescoastin_dog_tags",
  ];
  const rigs = [
    "sam",
    "kass",
    "3eys",
    "andu",
    "greatlegs",
    "highsmokezz",
    "john-wick",
    "leda",
    "noah-buddy",
    "squeaky",
    "taytrash",
    "wescoastin",
  ];
  rigs.forEach((rig, index) =>
    assert.equal(familyFor("gen2-" + rig).weapon_id, weapons[index]),
  );
  const ids = rosterFor(true).map((f) => familyFor(f.id).weapon_id);
  assert.deepEqual(ids.sort(), weapons.sort());
  for (const f of catalog(true).filter((f) => f.family)) {
    assert.ok(f.skins.default.fullBody);
    assert.equal(character(f.id).weaponId, f.family.weapon_id);
    assert.ok(f.family.states.length && f.family.sockets.length);
  }
  assert.equal(familyFor("slot-01"), undefined);
});
test("unconfigured presentation gateway falls back without a combat dependency", async () => {
  assert.deepEqual(await resolvedAppearance({}, "fighter", "gen2-sam"), {});
  assert.deepEqual(await resolvedAppearance({}, "bot:1", "gen2-sam"), {});
});
