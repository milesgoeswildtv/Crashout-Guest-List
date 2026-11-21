import { SlashCommandBuilder } from "discord.js";

const modeChoices = [{name:"Manual",value:"manual"},{name:"Automated",value:"automated"}];
const themeChoices = [{name:"Underground",value:"underground"},{name:"Bad Girls Club",value:"bad-girls-club"},{name:"Street",value:"street"}];
const slash = (name,description) => new SlashCommandBuilder().setName(name).setDescription(description);
const sub = (builder,name,description) => builder.setName(name).setDescription(description);
const text = (o,name,description,max=100,required=true) => o.setName(name).setDescription(description).setMaxLength(max).setRequired(required);
const integer = (o,name,description,min,max,required=true) => o.setName(name).setDescription(description).setMinValue(min).setMaxValue(max).setRequired(required);
const user = (o,description="Choose a player",required=true) => o.setName("player").setDescription(description).setRequired(required);
const id = o => text(o,"id","ID shown on the match or giveaway card");
const narrationTheme = o => o.setName("theme").setDescription("Choose a narration theme").addChoices(...themeChoices);
const mode = (o,required) => o.setName("mode").setDescription("Manual uses private picks. Automated uses a verifiable seed.").setRequired(required).addChoices(...modeChoices);

const giveaway = slash("giveaway","Manage a sponsor giveaway");
giveaway.addSubcommand(s => sub(s,"create","Create a draft giveaway")
  .addStringOption(o=>text(o,"name","Event name",80))
  .addStringOption(o=>text(o,"description","What players should know",120))
  .addStringOption(o=>text(o,"sponsor","Sponsor name",80))
  .addStringOption(o=>mode(o,true))
  .addIntegerOption(o=>integer(o,"limit","Maximum fighters",2,32))
  .addIntegerOption(o=>integer(o,"hours","Hours until entry closes, defaults to 24",1,168,false))
  .addBooleanOption(o=>o.setName("third-place").setDescription("Include a third-place match"))
  .addStringOption(o=>text(o,"artwork","Optional HTTPS sponsor artwork URL",500,false))
  .addStringOption(narrationTheme));
for (const [name,label] of Object.entries({
  open:"Open registration",close:"Close registration",start:"Seed and start the bracket",cancel:"Cancel an unfinished giveaway"
})) giveaway.addSubcommand(s=>sub(s,name,label).addStringOption(id));
giveaway.addSubcommand(s=>sub(s,"edit","Edit draft eligibility, entry window, description or artwork")
  .addStringOption(id)
  .addStringOption(o=>text(o,"description","What players should know",120,false))
  .addStringOption(o=>text(o,"artwork","Optional HTTPS sponsor artwork URL",500,false))
  .addIntegerOption(o=>integer(o,"hours","Hours from now until entry closes",1,168,false))
  .addIntegerOption(o=>integer(o,"minimum-matches","Minimum eligible ranked matches to enter",0,50,false))
  .addStringOption(narrationTheme));
giveaway.addSubcommand(s=>sub(s,"prizes","Configure a draft giveaway prize")
  .addStringOption(id)
  .addIntegerOption(o=>integer(o,"credits","Total prize in non-redeemable in-game credits",1,1000000,false))
  .addStringOption(o=>text(o,"split","Credit percentages such as 60/25/15",12,false))
  .addStringOption(o=>text(o,"sponsor-item","Non-cash sponsor items in podium order, separated by |",100,false)));
giveaway.addSubcommand(s=>sub(s,"replay","Replay a bracket match that ended without a winner")
  .addStringOption(id).addStringOption(o=>text(o,"match","Match ID shown on the fight card")));
giveaway.addSubcommand(s=>sub(s,"payout","Approve and record a podium prize")
  .addStringOption(id).addIntegerOption(o=>integer(o,"place","Eligible podium place",1,3)));

const admin = slash("arena-admin","Manage arena operations");
admin.addSubcommand(s=>sub(s,"health","Check Worker and D1 access"));
admin.addSubcommand(s=>sub(s,"sponsor","Set a player’s sponsor permission in this server").addUserOption(o=>user(o))
  .addBooleanOption(o=>o.setName("enabled").setDescription("Enable sponsor permission").setRequired(true)));
admin.addSubcommand(s=>sub(s,"moderate","Block or restore a player across the game").addUserOption(o=>user(o))
  .addBooleanOption(o=>o.setName("blocked").setDescription("Block this player").setRequired(true)));
admin.addSubcommand(s=>sub(s,"ledger","Inspect a player’s recent currency transactions").addUserOption(o=>user(o)));
admin.addSubcommand(s=>sub(s,"grant","Grant in-game credits").addUserOption(o=>user(o))
  .addIntegerOption(o=>integer(o,"credits","Non-redeemable credits",1,100000)));
admin.addSubcommand(s=>sub(s,"cancel-fight","Cancel a pending or active match and refund wagers").addStringOption(id));
admin.addSubcommand(s=>sub(s,"shop-item","Enable or disable a catalog item")
  .addStringOption(o=>text(o,"id","Catalog item ID"))
  .addBooleanOption(o=>o.setName("enabled").setDescription("Show item in the shop").setRequired(true)));
admin.addSubcommand(s=>sub(s,"feature","Feature a finished match for the current UTC day").addStringOption(id));

export const commands = [
  slash("guestlist","Open the CRASHØUT GUEST ŁIST"),
  slash("register","Join the guest list and choose your fighter")
    .addStringOption(o=>text(o,"name","Optional legacy profile name",24,false)),
  slash("profile","View a player and selected fighter").addUserOption(o=>user(o,"Player to inspect",false)),
  slash("challenge","Send a manual or automated callout")
    .addUserOption(o=>o.setName("opponent").setDescription("Opponent to fight").setRequired(true))
    .addStringOption(o=>mode(o,false))
    .addBooleanOption(o=>o.setName("friendly").setDescription("Keep the fight out of competitive rankings"))
    .addIntegerOption(o=>integer(o,"wager","Non-redeemable in-game credits committed by each fighter",0,100000,false)),
  slash("match","Inspect or spectate a match").addStringOption(id),
  slash("rivalry","View your head-to-head record").addUserOption(o=>user(o)),
  slash("leaderboard","Open fighting rankings"),
  slash("theme","View or change the server’s fight theme")
    .addSubcommand(s=>sub(s,"view","Show the active theme"))
    .addSubcommand(s=>sub(s,"set","Set the server’s narration theme")
      .addStringOption(o=>o.setName("theme").setDescription("Choose a theme").setRequired(true).addChoices(...themeChoices))),
  giveaway,
  admin
].map(command => command.toJSON());
