# Development status

`TESTED` denotes local evidence. `DEPLOYED` denotes a Cloudflare preview release unless indicated otherwise. `VERIFIED` requires the actual Discord end-to-end experience, including iPhone where relevant.

| Feature | Status | Implementation and dependencies | Tests and release evidence | Outstanding work |
| --- | --- | --- | --- | --- |
| Repository and environment audit | TESTED | [Audit](REPOSITORY_AUDIT.md), existing Worker and D1 | GitHub Actions, Cloudflare deployment metadata and read-only schema inspection | Compare current production client behavior on iPhone |
| Migrations and player identity | DEPLOYED | `migrations/0000–0006`, `src/game/players.js`, D1 | All seven migrations were confirmed in production D1 | Verify migrated Discord profiles |
| 21-fighter roster and 63 move names | TESTED | `assets/characters.json`, `src/discord/roster.js`, existing D1 selections | Completeness, legacy slots, move details, selection and register-and-select covered | Live Discord review and release |
| Manual combat and 1v1 challenges | DEPLOYED | `src/engine/combat.js`, `src/game/fights.js`, Discord battle panels | Full matrix, KOs, draw, lock, replay prevention, timeout and late submission tests pass | Real Discord interactions and mobile QA |
| Seeded automation and verification | DEPLOYED | `src/game/proof.js`, `scripts/verify-fight.js`, D1 and fight cards | Commitment, replay and tampering tests pass | Live Discord UI verification |
| Quick queue and spectators | DEPLOYED | `src/game/fights.js`, `src/discord/battle.js`, D1 | Queue pairing and spectator privacy tests pass | Live public card editing and recovery |
| Discord menu, fighter, shop and profile navigation | DEPLOYED | `src/discord/` and the command registration script | Signed local Worker smoke and component limit checks pass | Test app, command registration and iPhone test |
| Narration and asset rendering | DEPLOYED | `src/game/narration.js`, `src/themes`, `assets/manifest.json` | Theme and battle presentation tests pass | Approved character dialogue, portraits, poses, animations and custom sponsor-authored dialogue |
| Giveaway registration, bracket, placements and payout approval | DEPLOYED | `src/game/tournaments.js`, `src/discord/giveaways.js`, D1 | Odd bracket with byes, third place, replay and idempotent payout passes | Live organizer flow and non-cash fulfillment |
| Profiles, progression, rankings and rivalries | DEPLOYED | `src/game/records.js`, `migrations/0004_records.sql` | Ranking eligibility, history and head-to-head assertions pass | Live profile and rankings navigation |
| Shop, inventory, currency and wagers | DEPLOYED | `src/game/economy.js`, `migrations/0002_economy.sql` | Purchases, duplicate grants, equipment, rollback, wager reservation and settlement pass | Expand approved cosmetic catalog |
| Permissions, auditing and fight of the day | DEPLOYED | `src/game/admin.js`, `src/discord/guest-list.js` | Permission guard tested. Server admin can manually feature a finished match | Configure global operator IDs. Add automatic featured selection if desired |
| Roster art integration | TESTED | `assets/manifest.json`, `public/roster/`, `scripts/import-roster-art.py` | 18 source exports converted and 36 versioned WebP references verified | Art for The Moneyshot, The Bear and The Big.T, approved animation files, iPhone review |
| Foundation production release | DEPLOYED | Existing production Worker, D1, Discord app | Owner confirmed `/guestlist` responds. [Command registration](https://github.com/milesgoeswildtv/Crashout-Guest-List/actions/runs/44975253053) passed | Roster update review and release |

## Verification evidence

- The roster update passed 14 tests with coverage for Discord roster components, asset paths, all combat positions, and automated proof replay.

- The 12-test regression suite and syntax checks passed. Wrangler built the Worker and applied all seven migrations locally.
- [Isolated Cloudflare Preview](https://codex-guest-list-playable-crashout-guest-list.afterdarklabs.workers.dev) deployment `3dfaa103-1671-4bba-a960-310e38de8795` uses `crashout-guest-list-preview`. The Cloudflare API confirmed all seven migrations on that binding.
- Signed preview smoke passed for registration, roster persistence, shop and equip, manual move privacy, public fight message anchoring, wager settlement, automated commit/reveal, spectator reads, and giveaway completion and payout. The slowest response in that run was 713 ms from the managed development workspace. These requests exercised Discord interaction payloads with synthetic accounts and checked component limits.

## Known defects and verification gaps

- Discord-native signed requests have been simulated. Real iPhone rendering, delivery of ephemeral feedback, and Discord bot-token edits of public cards are unverified.
- The isolated preview uses a synthetic signing key. It does not exercise Discord’s live app credentials or production Cron. Local timeout behavior is covered by tests.
- Current roster review uses 18 provided artworks and a text-only card for the remaining three fighters. Approved gameplay animations and character-specific cosmetics are pending.
- Non-cash prize approvals record the recipient. Delivery is handled by the organizer.

## Telegram Mini App

The implementation adds an opt-in arcade API, React frontend, and additive D1 identity and tournament tables. See the [Mini App checklist and verification scope](docs/TELEGRAM_MINI_APP.md). Production Discord remains on its existing deployment.

| Feature | Status | Implementation and dependencies | Tests and release evidence | Outstanding work |
| --- | --- | --- | --- | --- |
| Guest idles and move playback | DEPLOYED | `assets/manifest.json`, `public/roster/`, `miniapp/arena.tsx`, `miniapp/screens.tsx` | 18 Node and 8 Playwright checks passed. The Telegram preview roster and all 16 idle files returned HTTP 200 for commit `0305e61`. [Preview build](https://github.com/milesgoeswildtv/Crashout-Guest-List/pull/4) | Five idle clips, authored move clips, on-device Telegram review |

## Guest Møtiøn Engine

| Feature | Status | Implementation and dependencies | Tests and release evidence | Outstanding work |
| --- | --- | --- | --- | --- |
| The Pixel reconstruction and HIGH pilot | TESTED | [Experimental lab](experiments/guest-motion/README.md), Blender, Python, Pillow, FFmpeg | 240 RGBA review frames and export formats checked. Three full-size benchmark frames. Experimental branch only. | Facial likeness, cloth finish and grip silhouette review. Remaining clips require approval of HIGH. |

## Generation II

| Feature | Status | Implementation and dependencies | Tests and release evidence | Outstanding work |
| --- | --- | --- | --- | --- |
| Generation II source registry | TESTED | [Roster manifests](generation-ii/manifests/roster.json), original Dropbox cards, graphics and game pieces | 12 identities confirmed and 47 references matched to source content hashes. Isolated from both games. | Highsmokezz standalone dossier absent. John Wick replacement equipment awaits a confirmed source. |
| Gate A gallery | TESTED | [Gallery and build instructions](generation-ii/README.md), Python and Pillow | Local desktop and iPhone-sized Chromium coverage for zoom, transparency, revision review, persistence and history transfer. | Actual device review. |
| Twelve Generation II standard masters | TESTED | `generation-ii/characters/`, native ImageGen, shared Gate A canvas and master packager | 12 PNGs checked for 2:3, RGBA, clear margins and a shared ground line. Pixel-exact assembly checked against the native image for each revision. | Owner review at Gate A. John Wick's body pass has an equipment approval hold. |
| Twelve Generation II Killer masters | TESTED | K01 artwork in `generation-ii/characters/`, roster manifest, and updated review gallery | All 12 PNG fingerprints match the ZIP. Shared alpha, canvas and ground line checks passed. Every Killer comparison loaded in iPhone-sized Chromium. | Owner review at Gate A. John Wick's Killer artwork also has an equipment approval hold. |
| Generation II skin selection | TESTED | D1 migration 0008, versioned look catalog, Mini App dossier, and Discord roster components | Local D1 and Discord dispatch tests. Desktop and iPhone-sized Chromium cover a saved skin, versus, and keeping the original appearance after equipping a different look. No deployment. | Live platform and physical device QA at Gate D. |
| Animation routing by skin | TESTED | [Skin production guide](generation-ii/documentation/SKINS.md), per-skin registry, and shared arcade playback | Local browser tests verified routing for IDLE, HIGH, MID, and LOW using test clips. Runtime has separate still art for every look. | Production character and costume rigs, authored clips for both looks, and visual review at Gates B and C. |
