# Telegram Mini App

## Audit and decisions

- Game baseline `bd81c37` contains the 21-fighter registry and 18 static artworks. The shared D1 engine owns simultaneous turns, escrow, rankings, brackets and seeded proofs. Existing guild records use Discord IDs. Keep these IDs as legacy player keys, and provision new Telegram players with opaque keys through an additive provider identity table.
- Network baseline `7774e21` documents a Supabase identity gateway with destination approvals. Its implementation includes claim/resolve functions, a destination catalog, friends, notifications and administrator announcements. Guest List does not have a verified OIDC client or public feed-publishing contract. The Mini App links to the official hosted Network hub and leaves SSO and feed publishing gated.
- Use the existing Worker, Wrangler and static asset directory. The Mini App uses a scoped D1 arena, polling, and the shared engine. Discord interaction handling stays separate. No additional backend fan-out is required for this release.
- The move handoff predates The Reroxy's Riot Board confirmation. Update that fighter's data to the approved skateboard. Other draft weapon descriptions remain attributed to the handoff. Keep unapproved animation material out of player-facing animation playback.

## Build checklist

- [x] Audit source repositories and establish migration and integration boundaries.
- [x] Implement the Telegram and browser shell, session validation and responsive roster.
- [ ] Connect the arena to manual and automatic 1v1, invitations and resume.
- [x] Connect practice, tournaments and spectator screens to the shared backend.
- [x] Validate isolated D1, desktop and mobile Chromium, and the Worker build.
- [ ] Verify the configured Telegram bot and OAuth callback on isolated HTTPS.
- [ ] Release after explicit approval.

## Local setup

Requires Node 22+ and npm. The Worker builds the frontend into `public/arcade/`. Keep generated output and local credentials out of Git.

```sh
npm ci
npx wrangler d1 migrations apply DB --local --persist-to .wrangler/arcade-local
npm run dev -- --local --var MINIAPP_DEVELOPMENT:1 --persist-to .wrangler/arcade-local
```

Open `http://localhost:8787/arcade/`. Use **Local player one** and **Local player two** in separate browser contexts for a real D1-backed 1V1. The local login routes require both an explicit flag and a loopback host. The first local player can exercise arcade administration. Three known fixture identities exist, with two exposed on the sign-in screen.

```sh
npm run check
npm test
npm run typecheck:mini
npm run lint:mini
npm run build
npx playwright install chromium
npm run test:mini:e2e
```

Playwright starts an isolated Wrangler runtime with its own migrated local D1. On systems with `/usr/bin/chromium` it uses that browser. Set `MINIAPP_CHROMIUM` to override the executable or `MINIAPP_SCREENSHOTS` to a writable folder for captures.

## HTTPS and Telegram setup

An isolated HTTPS Worker and its own D1 binding are required for Telegram client verification. Apply the existing migrations plus `0007_miniapp.sql` to that database only. Keep the production database out of the preview configuration. Configure these settings on the approved target.

| Variable | Purpose |
| --- | --- |
| `MINIAPP_PUBLIC_ORIGIN` | Exact HTTPS scheme and host, with no trailing slash or path. Enables the Mini App API on that origin. |
| `TELEGRAM_BOT_TOKEN` | Worker secret from @BotFather. The server uses it to validate signed Telegram launch data. |
| `TELEGRAM_BOT_USERNAME` | Bot username without `@`, used for Telegram invite deep links and conventional browser handoff. |
| `MINIAPP_DISCORD_CLIENT_ID` | Discord OAuth application ID for browser sign-in. |
| `MINIAPP_DISCORD_CLIENT_SECRET` | Discord OAuth client secret in the Worker. The bot token is a separate setting. |
| `MINIAPP_ADMIN_IDS` | Explicit comma-separated Guest List player IDs allowed to verify sponsors and exercise audited arcade administrator actions. |
| `MINIAPP_DEVELOPMENT` | Local fixture login flag. Leave unset on HTTPS targets. |

In @BotFather, create or select the bot and configure its Main Mini App and menu button with the isolated HTTPS URL ending in `/arcade/`. Add the exact callback `https://<approved-host>/api/miniapp/auth/discord/callback` to the Discord OAuth application. Users can sign in to the browser with Discord after that client is configured. Launch Telegram sign-in from the bot when the browser lacks signed Mini App launch data.

## Identity and match boundaries

- Telegram identities provision opaque `mini:` player keys. Discord OAuth uses Discord's verified subject and can attach to its existing D1 player record. Each provider has one unique subject link, and sessions store a digest of the cookie token.
- Link an unclaimed Telegram login from an authenticated Discord-backed profile. When both profiles already exist, sign in to the desired account separately. This release never merges balances, records or fighter selections. To unlink a provider, sign in with the other linked method.
- Mini App records use the Guest List arcade scope. Discord guild rankings stay scoped to each guild. A verified Discord participant can open a shared Mini App player-versus-player match by ID using the existing `/match` command and finish the same fight via its Discord buttons.
- The API authorizes match reads against participants or public spectator visibility. It returns the requester's current lock and resolved exchanges. All requests normalize MED to MID at the interface level. Automatic proof verification uses the original protocol.
- Invite codes are generated on the server with 70 bits of randomness, rate-limited, visible to the owner, and claimed in the same D1 transaction as the fight. Replaying a successful claim returns the same fight.
- Manual practice uses the shared engine and a separate server-side seed for the bot's choice. Practice results remain in history and are excluded from competitive rankings and rewards.
- Hybrid events persist modes per bracket node. The server processes up to two early automatic bouts per synchronization. Semifinals, final and third place use manual turns. Hosts can replay unresolved matches. Sponsor exemptions and fulfillment approvals are audited and scoped to explicit arcade administrators.

## Deliberate launch gates

- Telegram's actual iPhone and Android webviews and the live Discord OAuth callback require the bot, OAuth client and isolated HTTPS setup above.
- Network sign-in and promotional posting remain disabled until the hub approves a Guest List OAuth client and an authenticated publishing contract. The verified Network homepage is accessible.
- Credit wagers stay disabled in the Mini App. Existing Discord credit behavior is maintained. The current arcade tournament organizer flow supports audited non-cash sponsor prizes. No payments, cash prizes or transfers are integrated.
- 20 fighters have static art and 16 have looping idles. The Big.T uses a labeled artwork placeholder. The Angel, The Babydoll, The Behavior and The Pretty Boy use static artwork. Attack and recovery clips are pending.
- Official screenshots of the Telegram webviews, account merging, push notifications, external OAuth/Network verification and public release remain outside the locally verified result.

## Animation intake

The supplied GIFs are in Dropbox under `GUEST LIST / IDLE ANIMATIONS`. Name new files after the fighter, such as `THE REROXY IDLE.GIF`. Run `python scripts/import-roster-art.py --idle-dir /path/to/approved/idles` with Pillow installed. The importer uses one crop across all frames, preserves timing, and writes versioned transparent WebP assets and manifest entries. The Moneyshot and The Bear get static artwork from the first frame of their supplied clips.

An approved fighter asset entry can register `animations.idle`, `animations.HIGH`, `animations.MID`, and `animations.LOW` in `assets/manifest.json`. For move files, use the displayed names for identification or label them with the fighter and the combat category, such as `THE REROXY - HIGH.webp`. Register a transparent single-play file with `{ "kind": "webp", "src": "/roster/…", "durationMs": 900 }` or use `"kind": "gif"` for a GIF. For an evenly padded sprite sheet, use `{ "kind": "sheet", "src": "/roster/…", "frames": 8, "columns": 4, "width": 320, "height": 480, "fps": 12 }`. Keep a consistent baseline and scale. Set `mirrorSafe: true` only for art approved to face the other direction.

The dossier opens on idle, previews the selected move once, and returns to idle. The versus screen shows both fighters before the match, then moves into the arena automatically or via Enter arena. The arena plays attack clips only for server-resolved exchanges. A missing or failed move clip falls back to idle, and a missing idle falls back to still artwork. Reduced motion and Data saver both use still artwork.

## Verification

- 18 Node tests pass, including the legacy combat, currency and tournament suite, Telegram signature tampering, replay and conflict checks, cross-surface turn resolution, queue blocking and persisted hybrid phases.
- Eight Playwright tests pass across desktop and an iPhone 13-sized Chromium viewport. They cover roster selection, dossier animation, the versus introduction, practice, two-account private turns, concurrent invite claims, automatic proof, private tournament entry and admin controls. Attack playback tests inject fixture metadata into the browser's roster response.
- Syntax check, TypeScript check, unused-code lint and Wrangler dry-run build pass. The only actor credentials used in browser tests are isolated local fixtures.
