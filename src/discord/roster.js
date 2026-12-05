import { appearanceFor, rosterFor, skinFor } from "../game/characters.js";
import { positions } from "../engine/combat.js";
import { artwork, button, menu, panel, positionLabel, row, safe, select, discordText } from "./ui.js";

export const rosterPageSize = 25;
export function rosterPanel(player, id, origin, {preview=false,skins={}} = {}) {
  const roster=rosterFor(preview);
  const fighter = roster.find(f=>f.id===(id ?? player?.character_id)) ?? roster.find(f=>f.assets.fullBody) ?? roster[0];
  const look=appearanceFor(fighter,skins[fighter.id]);
  const equippedSkin=skinFor(fighter,skins[fighter.id]);
  const skinOptions=Object.entries(fighter.skins).slice(0,25);
  const index = roster.indexOf(fighter);
  const page = Math.max(0,Math.floor(index/rosterPageSize));
  const selected = player?.character_id===fighter.id;
  const navigation = [];
  if (page>0) navigation.push(button("Previous fighters",`roster-page:${page-1}`));
  if ((page+1)*rosterPageSize<roster.length) navigation.push(button("More fighters",`roster-page:${page+1}`));
  const equip = button(selected ? "Selected" : "Select fighter",`choose:${fighter.id}`,selected ? 2 : 3);
  if (selected) equip.disabled = true;
  return panel(safe(fighter.displayName),positions.map(category =>
    `**${positionLabel(category)}** · ${safe(fighter.moves[category].name)}`).join("\n"),[
    select("roster:show",`Browse ${roster.length} free fighters`,roster.slice(page*rosterPageSize,(page+1)*rosterPageSize)
      .map(f=>({label:f.displayName.slice(0,100),value:f.id,default:f.id===fighter.id}))),
    ...(skinOptions.length>1 ? [select(`skin:${fighter.id}`, "Choose a skin",skinOptions.map(([id,skin])=>
      ({label:skin.label,value:id,default:id===equippedSkin})))] : []),
    row(equip,button("Move details",`fighter-moves:${fighter.id}`),button("Profile","nav:profile")),
    ...(navigation.length ? [row(...navigation)] : []),
    row(button("Inventory","nav:inventory"),...menu.components)
  ],{
    ...artwork(look,"fullBody",origin),
    footer:{text:`Fighter ${index+1} of ${roster.length} · ${selected ? "Your fighter" : "Free to select"}${look.skinLabel ? ` · ${look.skinLabel}` : ""}`}
  });
}

export function fighterMoves(fighter, origin) {
  const fields = positions.map(category => ({
    name:`${positionLabel(category)} · ${fighter.moves[category].name}`,
    value:discordText(fighter.moves[category].description).slice(0,1024)
  }));
  return panel(`${safe(fighter.displayName)} · move details`,"Draft descriptions for animation reference.",[
    row(button("Back to fighter",`browse-fighter:${fighter.id}`))
  ],{fields,...artwork(fighter,"portrait",origin)});
}
