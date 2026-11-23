import { getTheme } from "../themes/index.js";
import { fighterFor } from "./characters.js";

const library = {
  identical: [
    "Same read. The room gets loud for absolutely nothing.",
    "Perfectly synchronized bad decisions. Neither fighter gives an inch.",
    "Both fighters go for the same opening. The opening declines."
  ],
  exchange: [
    "{winner} takes the exchange. {loser} makes sure it costs something.",
    "{winner} gets the better angle. {loser} collects a little interest on the way out.",
    "{winner} gets the room on their side. {loser} gets a receipt."
  ],
  critical: [
    "The next clean exchange could end this.",
    "Somebody by the door just stopped pretending to check IDs.",
    "The room goes quiet enough to hear the ice melt."
  ],
  simultaneous_knockout: ["Double knockout. Everybody gets carried out."],
  knockout: ["{winner} stays standing. The room has its answer."],
  decision: ["{winner} gets the decision on remaining health."],
  draw: ["Even on the cards. Everybody keeps arguing outside."]
};

export function entrance(fight, names) {
  return getTheme(fight.theme).opening({ name: names.a }, { name: names.b });
}

export function narrate(fight, picks, result, previous = "") {
  const fighters = {a:fighterFor(fight.a_character),b:fighterFor(fight.b_character)};
  const a = fighters.a.moves[picks.a];
  const b = fighters.b.moves[picks.b];
  const edge = result.damage.a > result.damage.b ? "a" : "b";
  const winner = result.winner || edge;
  const event = result.reason ?? (picks.a === picks.b ? "identical" : "exchange");
  const templates = [...(result.reason ? [] : [...a.narration,...b.narration]), ...(event === "exchange" ? getTheme(fight.theme).exchange : []), ...library[event]];
  const label = side => fighters.a.id === fighters.b.id ? `Side ${side.toUpperCase()}` : fighters[side].displayName;
  const render = template => template.replaceAll("{winner}",label(winner))
    .replaceAll("{loser}",label(winner === "a" ? "b" : "a"));
  const lines = templates.map(render).filter(line => !previous.includes(line));
  const pool = lines.length ? lines : templates.map(render);
  const line = pool[(fight.round - 1) % pool.length];
  const critical = !result.reason && Math.min(result.hp.a,result.hp.b) <= JSON.parse(fight.rules).losingDamage;
  return `${a.name} / ${b.name} · ${line}${critical ? ` ${library.critical[fight.round % library.critical.length]}` : ""}`;
}
