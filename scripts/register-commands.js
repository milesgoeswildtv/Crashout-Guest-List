import { REST, Routes, SlashCommandBuilder, PermissionFlagsBits } from "discord.js";

const token = process.env.DISCORD_BOT_TOKEN;
const appId = process.env.DISCORD_APPLICATION_ID;
if (!token || !appId) throw new Error("Set DISCORD_BOT_TOKEN and DISCORD_APPLICATION_ID.");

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
      .addStringOption(o => o.setName("theme").setDescription("Choose a theme").setRequired(true).addChoices(...themeChoices))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild))
].map(c => c.toJSON());

const rest = new REST({ version: "10" }).setToken(token);
await rest.put(Routes.applicationCommands(appId), { body: commands });
console.log("Registered CRASHOUT GUEST LIST commands.");
