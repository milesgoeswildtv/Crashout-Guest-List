# CRASHOUT GUEST LIST

Automated Discord fighting league with a shared combat engine and swappable theme packs.

## Architecture
- Cloudflare Worker receives Discord interactions and renders commands.
- Cloudflare D1 stores fighters, records, challenges and match history.
- `src/engine` is Discord-independent: deterministic inputs + injected RNG make combat testable.
- `src/themes` supplies presentation, move names and narration without duplicating combat rules.

## First themes
- Bad Girls Club
- Underground
- Street

## Commands (initial slice)
- `/register` — create a fighter
- `/profile` — view your fighter
- `/challenge opponent` — challenge another registered fighter
- `/leaderboard` — top fighters

Combat is automated. Players do not select attacks during a match.

## Setup
1. Create a D1 database and apply `database/schema.sql`.
2. Set Worker secrets: `DISCORD_PUBLIC_KEY`, `DISCORD_APPLICATION_ID`, `DISCORD_BOT_TOKEN`.
3. Set `DB` binding in `wrangler.toml`.
4. Deploy the Worker and set its URL as Discord's Interactions Endpoint URL.
5. Run `npm install`, then `npm run register-commands` to publish slash commands.

No production credentials belong in the repository.
