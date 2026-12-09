import { familyFor } from "./armory.js";
import manifest from "../../assets/manifest.json" with { type: "json" };
import registry from "../../assets/characters.json" with { type: "json" };
import generationTwo from "../../assets/generation-ii.json" with { type: "json" };
import { positions } from "../engine/combat.js";

const slotIds = Array.from({length:10},(_,i)=>`slot-${String(i+1).padStart(2,"0")}`);
const approved = new Map([...registry.characters,...generationTwo.fighters].map(fighter=>[fighter.id,fighter]));

function makeFighter(id) {
  const definition = approved.get(id);
  const slot = id.slice(-2);
  const assets = definition?.skins?.default ?? manifest.characters[id] ?? manifest.placeholder;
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
    ...(familyFor(id) ? {weapon:familyFor(id).display_name,weaponId:familyFor(id).weapon_id} : {}),
    id, ageClassification:"adult", placeholder:!definition,
    assets,
    skins:definition?.skins ?? {default:{...assets,label:"Default"}},
    assetVersion:manifest.characters[id]?.version ?? manifest.version,
    moves:Object.freeze(moves)
  });
}

const characters = new Map([...new Set([...slotIds,...approved.keys()])].map(id=>[id,makeFighter(id)]));
export const roster = Object.freeze([...characters.values()].filter(fighter=>fighter.availability==="free"));
export const character = id => characters.get(id);
export const fighterFor = id => character(id) ?? roster[0];

const secondRoster = Object.freeze(generationTwo.fighters.map(fighter=>character(fighter.id)));
export const rosterFor = preview => preview ? secondRoster : roster;
export const selectable = (fighter,preview) => preview ? fighter?.generation===2 : fighter?.availability==="free";
export const previewFighterId = id => selectable(character(id),true) ? id : secondRoster[0].id;
export const skinFor = (fighter,id) => Object.hasOwn(fighter.skins,id) ? id : "default";

export function appearanceFor(fighter,id) {
  const skin=fighter.skins[skinFor(fighter,id)];
  return {...fighter,assets:skin,skinLabel:Object.keys(fighter.skins).length>1 ? skin.label : null};
}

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
