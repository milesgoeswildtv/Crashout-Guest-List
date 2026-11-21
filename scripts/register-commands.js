import { REST, Routes, SlashCommandBuilder } from "discord.js";

const token = process.env.DISCORD_TOKEN || process.env.DISCORD_BOT_TOKEN;
const appId = process.env.DISCORD_CLIENT_ID || process.env.DISCORD_APPLICATION_ID;
if (!token || !appId) throw new Error("Set DISCORD_TOKEN and DISCORD_CLIENT_ID (or the legacy variable names).");

const themeChoices = [
  { name: "Underground", value: "underground" },
  { name: "Bad Girls Club", value: "bad-girls-club" },
  { name: "Street", value: "street" }
];
const commands = [
  new SlashCommandBuilder().setName("register").setDescription("Put your fighter on the guest list")
    .addStringOption(o => o.setName("name").setDescription("Your fighter name").setMaxLength(24)),
  new SlashCommandBuilder().setName("profile").setDescription("View a fighter profile")
    .addUserOption(o => o.setName("player").setDescription("Fighter to inspect")),
  new SlashCommandBuilder().setName("challenge").setDescription("Call out another registered fighter")
    .addUserOption(o => o.setName("opponent").setDescription("Who are you calling out?").setRequired(true)),
  new SlashCommandBuilder().setName("leaderboard").setDescription("Top fighters in the league"),
  new SlashCommandBuilder().setName("theme").setDescription("View or change this server's fight theme")
    .addSubcommand(s => s.setName("view").setDescription("Show the active theme"))
    .addSubcommand(s => s.setName("set").setDescription("Set the active server theme")
      .addStringOption(o => o.setName("theme").setDescription("Choose a theme").setRequired(true).addChoices(...themeChoices)))
].map(c => c.toJSON());

const rest = new REST({ version: "10" }).setToken(token);
const route = Routes.applicationCommands(appId);
// Discord rejects bulk command updates that omit an existing Entry Point command.
// Preserve that app-owned command while replacing this bot's slash-command set.
const existingCommands = await rest.get(route);
const entryPointCommands = existingCommands.filter(command => command.type === 4);
await rest.put(route, { body: [...entryPointCommands, ...commands] });
console.log("Registered CRASHOUT GUEST LIST commands.");
