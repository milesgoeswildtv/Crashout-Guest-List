import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { readFileSync } from "node:fs";
import { syncNetworkEconomy, readNetworkEntitlements } from "../src/game/network-economy.js";

const first = "e12dbdfa-cd00-4000-8000-000000000001";
const second = "e12dbdfa-cd00-4000-8000-000000000002";
const now = Date.parse("2026-12-05T18:00:00.000Z");
const env = { NETWORK_ECONOMY_ENABLED: "true", NETWORK_ECONOMY_URL: "https://economy.invalid/functions/v1/economy-gateway",
  NETWORK_ECONOMY_KEY: "never-used-for-an-external-network-request", NETWORK_ECONOMY_CUTOVER_AT: "2026-12-05T00:00:00.000Z" };

test("verified linked participants sync real terminal fights once, ignoring wagers and empty fights", async () => {
  const sql = new DatabaseSync(":memory:");
  sql.exec(`CREATE TABLE players(discord_id TEXT PRIMARY KEY);
    CREATE TABLE fights(id TEXT PRIMARY KEY,a TEXT,b TEXT,mode TEXT,winner TEXT,state TEXT,wager INTEGER,finished_at INTEGER);
    CREATE TABLE fight_rounds(fight_id TEXT);
    INSERT INTO players VALUES ('host'),('challenger'),('stranger');`);
  sql.exec(readFileSync(new URL("../migrations/0007_network_economy_bridge.sql",import.meta.url),"utf8"));
  sql.prepare("INSERT INTO network_economy_subjects VALUES (?,?,?)").run("host",first,now);
  sql.prepare("INSERT INTO network_economy_subjects VALUES (?,?,?)").run("challenger",second,now);
  const insert = sql.prepare("INSERT INTO fights VALUES (?,?,?,?,?,?,?,?)");
  insert.run("recorded-fight","host","challenger","manual","host","finished",0,now-1000);
  insert.run("unfinished-fight","host","challenger","manual",null,"active",0,now-1000);
  insert.run("legacy-wager","host","challenger","manual","host","finished",25,now-1000);
  insert.run("empty-fight","host","challenger","manual","host","finished",0,now-1000);
  sql.exec("INSERT INTO fight_rounds VALUES ('recorded-fight'),('legacy-wager')");
  const db = { prepare(text) { return { bind(...params) {
    const statement = sql.prepare(text);
    return { run: async () => statement.run(...params), first: async () => statement.get(...params),
      all: async () => ({ results: statement.all(...params) }) };
  } }; } };
  const deliveries = [];
  const send = async (_url, options) => {
    deliveries.push(JSON.parse(options.body));
    return Response.json({ ok: true });
  };
  await syncNetworkEconomy(db,{ ...env, NETWORK_ECONOMY_ENABLED: "false" },now,send);
  assert.equal(deliveries.length,0);
  await syncNetworkEconomy(db,env,now,send);
  await syncNetworkEconomy(db,env,now+60_000,send);
  assert.equal(deliveries.length,2);
  assert.deepEqual(deliveries.map(r => [r.player,r.event.reference,r.event.context.outcome]).sort(),
    [[first,"recorded-fight","win"],[second,"recorded-fight","loss"]]);
  assert.equal((await readNetworkEntitlements(db,env,"stranger",send)).status,404);
  assert.equal((await readNetworkEntitlements(db,env,"host",send)).status,200);
  assert.equal(deliveries.at(-1).action,"snapshot");
  sql.close();
});
