# CRASHOUT GUEST LIST

An automated Discord fighting league. Players create fighters, call each other out, and the bot runs the entire match. One shared combat engine supports interchangeable theme packs.

## Included in this first playable slice

- Fighter registration and profiles
- Callouts with **Accept Fight / Decline** buttons
- Fully automated turn-based combat (players do not choose attacks)
- Three theme packs: Underground, Bad Girls Club, Street
- Per-server active theme, changed by a server manager
- Fight narration, health bars, winner, XP, records, streaks and leaderboard
- Cloudflare Worker + D1 persistence
- Node test suite and GitHub Actions test workflow

## Commands

| Command | What it does |
| --- | --- |
| `/register [name]` | Create your fighter |
| `/profile [player]` | View fighter stats |
| `/challenge opponent` | Call out a registered player |
| `/leaderboard` | View the top 10 fighters |
| `/theme view` | Show this server's active theme |
| `/theme set theme` | Change the server's theme (Manage Server required) |

The opponent accepts or declines from the challenge message. Accepting starts the automated fight immediately.

## Architecture

- `src/engine` — Discord-independent combat rules.
- `src/themes` — theme-specific moves and narration only.
- `src/worker.js` — Discord interactions endpoint.
- `database/schema.sql` — D1 schema.
- `tests` — deterministic combat tests.

Themes do not duplicate or fork the combat engine.

## Deploy

### 1. Create the D1 database

From the repository root:

```bash
npx wrangler d1 create crashout-guest-list
```

Copy the returned database UUID into `wrangler.toml` in place of `REPLACE_WITH_D1_DATABASE_ID`. Then apply the schema:

```bash
npx wrangler d1 execute crashout-guest-list --remote --file=database/schema.sql
```

### 2. Configure Discord

Create a Discord application and bot in the Discord Developer Portal. Enable the bot and install it to your server with the `applications.commands` scope. The bot needs permission to view channels and send messages; slash commands and buttons are handled through interactions.

In the application, copy the **Public Key** and **Application ID**. Set these Worker secrets:

```bash
npx wrangler secret put DISCORD_PUBLIC_KEY
npx wrangler secret put DISCORD_APPLICATION_ID
```

Deploy the Worker:

```bash
npm install
npx wrangler deploy
```

Set the Discord application's **Interactions Endpoint URL** to the deployed Worker URL. Keep the Application ID and bot token available locally for the command-registration step.

### 3. Register slash commands

On a trusted local machine, set the bot token as an environment variable and run:

```bash
DISCORD_BOT_TOKEN=your_bot_token DISCORD_APPLICATION_ID=your_application_id npm run register-commands
```

Do not commit bot tokens, public keys, or other credentials. Never paste them into chat.

### 4. Run tests

```bash
npm install
npm test
```

GitHub Actions runs the same test suite on pushes to `main` and pull requests.

## Current scope / next production work

This is the initial playable Discord slice, not a fully launched production service. Before opening it to a large server, add automated interaction-load tests, challenge expiry/cleanup, moderation controls, rate limits, richer visual battle cards, tournament brackets, move unlocks and full progression balancing. D1 must be provisioned and the Worker must be deployed with the Discord application's real credentials before the bot can answer interactions.
