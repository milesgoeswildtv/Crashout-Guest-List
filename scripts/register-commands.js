import { REST, Routes, SlashCommandBuilder } from "discord.js";

const token = process.env.DISCORD_BOT_TOKEN;
const appId = process.env.DISCORD_APPLICATION_ID;
if (!token || !appId) throw new Error("Set DISCORD_BOT_TOKEN and DISCORD_APPLICATION_ID.");

const commands = [
  new SlashCommandBuilder().setName("register").setDescription("Put your fighter on the guest list")
    .addStringOption(o => o.setName("name").setDescription("Your fighter name").setMaxLength(24)),
  new SlashCommandBuilder().setName("profile").setDescription("View a fighter profile")
    .addUserOption(o => o.setName("player").setDescription("Fighter to inspect")),
  new SlashCommandBuilder().setName("challenge").setDescription("Challenge another registered fighter")
    .addUserOption(o => o.setName("opponent").setDescription("Who are you calling out?").setRequired(true)),
  new SlashCommandBuilder().setName("fight").setDescription("Accept your pending challenge and let the bot fight"),
  new SlashCommandBuilder().setName("leaderboard").setDescription("Top fighters in the league")
].map(c => c.toJSON());

const rest = new REST({ version: "10" }).setToken(token);
await rest.put(Routes.applicationCommands(appId), { body: commands });
console.log("Registered CRASHOUT GUEST LIST commands.");
