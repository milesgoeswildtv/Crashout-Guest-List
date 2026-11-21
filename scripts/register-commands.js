import { REST, Routes } from "discord.js";
import { commands } from "../src/discord/commands.js";

const token = process.env.DISCORD_TOKEN || process.env.DISCORD_BOT_TOKEN;
const appId = process.env.DISCORD_CLIENT_ID || process.env.DISCORD_APPLICATION_ID;
const guild = process.env.DISCORD_TEST_GUILD_ID;
if (!token || !appId) throw new Error("Set DISCORD_TOKEN and DISCORD_CLIENT_ID (or the legacy variable names).");

const rest = new REST({version:"10"}).setToken(token);
const route = guild ? Routes.applicationGuildCommands(appId,guild) : Routes.applicationCommands(appId);
// Keep existing app-owned Discord Entry Point commands during bulk registration.
const entryPoints = guild ? [] : (await rest.get(route)).filter(command => command.type === 4);
await rest.put(route,{body:[...entryPoints,...commands]});
console.log(`Registered CRASHØUT GUEST ŁIST ${guild ? "test guild" : "global"} commands.`);
