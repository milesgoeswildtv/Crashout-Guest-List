import manifest from "../../assets/manifest.json" with { type: "json" };
import registry from "../../assets/characters.json" with { type: "json" };
import { positions } from "../engine/combat.js";

const slotIds = Array.from({length:10},(_,i)=>`slot-${String(i+1).padStart(2,"0")}`);
const approved = new Map(registry.characters.map(fighter=>[fighter.id,fighter]));

function makeFighter(id) {
  const definition = approved.get(id);
  const slot = id.slice(-2);
  const moves = Object.fromEntries(positions.map(category => {
    const move = definition?.moves?.[category];
    return [category,Object.freeze({
      name:category, description:"Standard position", icon:null, animation:null, narration:[], impact:null,
      ...move, id:`${id}-${category.toLowerCase()}`, characterId:id, category
    })];
  }));
  return Object.freeze({
    name:`Slot ${slot}`, displayName:`Fighter ${slot} · temporary`,
    personality:null, biography:null, description:definition ? null : manifest.placeholder.label,
    visualIdentity:null, palette:[], signatureOutfit:null, cosmeticCompatibility:["profile","universal"],
    availability:"free", ...definition,
    id, ageClassification:"adult", placeholder:!definition,
    assets:manifest.characters[id] ?? manifest.placeholder,
    assetVersion:manifest.characters[id]?.version ?? manifest.version,
    moves:Object.freeze(moves)
  });
}

const characters = new Map([...new Set([...slotIds,...approved.keys()])].map(id=>[id,makeFighter(id)]));
export const roster = Object.freeze([...characters.values()].filter(fighter=>fighter.availability==="free"));
export const character = id => characters.get(id);
export const fighterFor = id => character(id) ?? roster[0];

export function assetUrl(fighter,key,origin = manifest.baseUrl) {
  const path = fighter.assets[key];
  if (!path) return null;
  try {
    const url = new URL(path,origin ?? undefined);
    return url.protocol==="https:" ? url.href : null;
  } catch {
    return null;
  }
}
