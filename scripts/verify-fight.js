import { readFileSync } from "node:fs";
import { verifyProof } from "../src/game/proof.js";

const record = JSON.parse(readFileSync(process.argv[2] ?? 0,"utf8"));
const fight = {...record,mode:"automated",rules:JSON.stringify(record.rules)};
const rounds = record.exchanges.map(row => {
  const [round,pick_a,pick_b,damage_a,damage_b,hp_a,hp_b,result,winner] = row;
  return {round,pick_a,pick_b,damage_a,damage_b,hp_a,hp_b,result,winner};
});
const verified = await verifyProof(fight,rounds);
console.log(verified ? "Commitment and recorded exchanges verified." : "Verification failed.");
if (!verified) process.exitCode = 1;
