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

An isolated HTTPS Worker and its own D1 binding are required for Telegram client verification. Apply all migrations through `0008_network_sign_in.sql` to the preview database. Keep the production database out of the preview configuration. Configure these settings on the approved target.

| Variable | Purpose |
| --- | --- |
| `MINIAPP_PUBLIC_ORIGIN` | Exact HTTPS scheme and host, with no trailing slash or path. Enables the Mini App API on that origin. |
| `TELEGRAM_BOT_TOKEN` | Worker secret from @BotFather. Retain the bot configuration for Telegram distribution and native bot features. |
| `TELEGRAM_BOT_USERNAME` | Bot username without `@`, used for Telegram invite deep links and conventional browser handoff. |
| `NETWORK_OIDC_CLIENT_ID` | Guest Łist’s confidential CrashØut Network OAuth client ID. |
| `NETWORK_OIDC_CLIENT_SECRET` | OAuth client secret stored in the Worker. |
| `MINIAPP_ADMIN_IDS` | Explicit comma-separated Guest List player IDs allowed to verify sponsors and exercise audited arcade administrator actions. |
| `MINIAPP_DEVELOPMENT` | Local fixture login flag. Leave unset on HTTPS targets. |

In @BotFather, point the Main Mini App and menu button to the approved HTTPS arcade URL. In CrashØut Network, register that exact arcade origin plus `/api/miniapp/auth/network/callback` as the Guest Łist OAuth callback. Verify sign-in from a normal browser and from Telegram’s webview before release.

## Identity and match boundaries

- Website accounts use the verified CrashØut Network subject as their stable Guest Łist player identity. Desktop browsers and the Telegram webview use the same OAuth flow. Existing bot-side Discord and Telegram credentials continue to serve native game features.
- Browser sessions are valid only for Network-authenticated players or explicit loopback fixtures. Prior provider-specific arcade accounts remain in storage.