# CRASHØUT GUEST ŁIST

A Discord-native fighting league with manual and seeded automated matches. Open `/guestlist` in a server to register, browse free fighter slots, start a fight, enter a giveaway, inspect records or shop. The roster uses ten temporary slots while the final adult characters and artwork go through approval.

| Discord entry point | What it opens |
| --- | --- |
| `/guestlist` | Main menu and help |
| `/register` and `/profile` | Player identity, selected fighter, recent matches and cosmetics |
| `/challenge` and `/match` | Callouts, live fight cards, battle logs and automated proofs |
| `/rivalry` and `/leaderboard` | Head-to-head records and server rankings |
| `/giveaway` | Draft, publish, seed, replay, cancel and approve giveaways |
| `/theme` and `/arena-admin` | Server themes, moderation and operator tools |

Manual fighters privately lock one position per exchange. MID beats HIGH, LOW beats MID, and HIGH beats LOW. Identical picks deal zero. Both fighters take damage simultaneously. Under the default rules one missing lock forfeits and two missing locks end in timeout. Double knockouts draw. Automated matches use the same rules. The commitment is visible before either fighter can run an automated match. In a completed match, **Verify fight** provides a replayable record.

Wagers use non-redeemable credits. Both stakes are reserved at acceptance. The winner receives the pot and no-winner results refund both players. The shop starts with profile titles. Giveaways use single-elimination brackets with optional third place and audited replay of unresolved matches. Organizers fund credit prizes from their own balances when opening registration. Sponsor items are fulfilled by the sponsor after approval is recorded.

## Development

Requires Node 22 or newer. The Wrangler configuration contains the established production Worker name and D1 binding. Run local commands with the local binding.

```sh
npm ci
npm run check
npm test
npx wrangler d1 migrations apply DB --local
npm run dev
npm run build
```

`database/schema.sql` is the legacy schema snapshot. `migrations/` is the source for applying schema changes. The first migration establishes the legacy schema for clean databases. Subsequent migrations preserve existing player and match rows and introduce the current game tables. `src/engine` and `src/game` implement game services. `src/discord` owns command and component rendering. `assets/manifest.json` owns artwork references.

### Preview and release

Use a Cloudflare Worker Preview with a separate D1 binding. See [the recorded implementation decisions](IMPLEMENTATION_LOG.md) and [status](DEVELOPMENT_STATUS.md). A synthetic signing key can exercise the preview Worker with `node scripts/smoke-preview.js PREVIEW_URL PRIVATE_KEY_FILE`. Use a separately installed Discord test application for actual client QA because an application uses a single Interactions Endpoint URL. Set the preview's `DISCORD_PUBLIC_KEY` and `DISCORD_TOKEN` from that test application and use `DISCORD_TEST_GUILD_ID` to register test-guild commands. Keep credentials in the Wrangler secret store or git-ignored local files.

The production Discord app and D1 database already exist. Before release, verify preview flows from two Discord accounts on iPhone, including public card edits, private locks, tournament completion, wallet changes and the battle proof. The production bindings include the Discord signing key and bot token. Configure `GLOBAL_ADMIN_IDS` with approved Discord user IDs for cross-server ledger, balance, moderation and catalog actions. Those actions also require administrator permission in the invoking server. Dispatch the production command registration workflow from main after the schema and Worker are released. The command script preserves the app’s global Entry Point.

### Verify an automated fight

Copy the JSON from Discord's **Verify fight** to a file and run:

```sh
node scripts/verify-fight.js fight-proof.json
```

Protocol `crashout-auto-v1` uses a 32-byte random seed. The commitment is the hex-encoded SHA-256 of the raw seed bytes. For each player slot, compute HMAC-SHA-256 keyed by the seed over the UTF-8 JSON array `["crashout-auto-v1", matchId, participantA, participantB, round, slot, counter]`. Slots are `a` and `b`, rounds start at one and the rejection counter starts at zero. Scan the HMAC output for the first byte below 255. If every byte is 255, increment the counter. Index `[HIGH, MID, LOW]` using the accepted byte modulo three. Compare the commitment with the value shown before the match and replay each exchange with the rules included in the record.

### Replace temporary art

Add approved definitions to `assets/characters.json`. Populate the ten existing slot IDs to preserve player selections, and use the manifest’s versioned HTTPS URLs for their artwork. The asset slots cover master, portrait, full body, idle, each position, block, hit, victory and defeat. The current Discord surfaces use portrait and full body when present. Missing assets fall back to a labeled fighter slot.
