import { fighterFor, roster } from "../game/characters.js";
import { positions } from "../engine/combat.js";
import { artwork, button, menu, panel, positionLabel, row, safe, select, discordText } from "./ui.js";

export const rosterPageSize = 25;
const firstIllustrated = roster.find(fighter=>fighter.assets.fullBody);

export function rosterPanel(player, id, origin) {
  const fighter = fighterFor(id ?? player?.character_id ?? firstIllustrated?.id);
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
    row(equip,button("Move details",`fighter-moves:${fighter.id}`),button("Profile","nav:profile")),
    ...(navigation.length ? [row(...navigation)] : []),
    row(button("Inventory","nav:inventory"),...menu.components)
  ],{
    ...artwork(fighter,"fullBody",origin),
    footer:{text:`Fighter ${index+1} of ${roster.length} · ${selected ? "Your fighter" : "Free to select"}`}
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
