# CRASHØUT GUEST ŁIST

A Discord-native fighting league with manual and seeded automated matches. Open `/guestlist` in a server to register, browse free fighter slots, start a fight, enter a giveaway, inspect records or shop. The roster interface supports 21 free fighters. It reuses the first ten fighter slot IDs from the original release.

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

### Update roster artwork

Download approved exports from the roster's `GUEST LIST SVG` folder into a local directory. Keep the original character name in each filename. Run the importer with Python, Pillow, and Inkscape installed.

```sh
python3 scripts/import-roster-art.py /path/to/downloaded-roster
```

The importer prefers SVG when both source formats are supplied. It builds versioned WebP portraits and full-body images under `public/roster/` and updates `assets/manifest.json`. Workers Static Assets serves these files from the existing game hostname. Discord cards keep the text and move controls available when artwork is missing. Keep work-in-progress animations in the source folder until they are approved for use.

`assets/characters.json` follows the numbered [roster move handoff](docs/CRASHOUT_ROSTER_MOVE_LIST_CODEX.md). Entries 01–10 retain their original slot IDs and entries 11–21 use stable named IDs. MED is the player-facing label for the engine's MID position. Draft move descriptions appear on the optional move-details card.

## Telegram Mini App

The arcade frontend lives under `miniapp/` and connects to the existing Worker at `/api/miniapp/`. See the [Mini App audit, local setup, release gates, and BotFather runbook](docs/TELEGRAM_MINI_APP.md).

## Network web sign-in

The arcade website uses CrashØut Network as its account provider. Telegram Mini App sessions still verify Telegram's signed launch data for the in-bot game. Discord interaction credentials authenticate the Discord bot.

Apply the D1 migrations through `0008_network_sign_in.sql` to the target environment before deploying this Worker. Register a confidential OAuth client in the CrashØut project using the Worker origin's exact `/api/miniapp/auth/network/callback` URL. Configure `MINIAPP_PUBLIC_ORIGIN`, `NETWORK_OIDC_CLIENT_ID`, and the Worker secret `NETWORK_OIDC_CLIENT_SECRET` on that same deployment. The Network authorizes the player with a PKCE code and the Worker verifies the signed ID token before creating a local session. Repeat sign-in resolves the same fighter. Until the credentials are configured, the website shows the Network option as pending.

After verifying the hosted exchange, remove the site's legacy Discord OAuth credentials where provisioned. Existing in-bot game credentials are managed separately.
