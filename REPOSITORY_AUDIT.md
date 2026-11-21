# Repository audit

Audited baseline `583c6e9` on 2026-11-21.

- The Cloudflare API reports the existing `crashout-guest-list` Worker and matching D1 binding `DB`. The active Worker version is `ca22575a-77f7-4e88-88e7-43cad349eff3`, deployed at 06:23 UTC. Its listed names include `DISCORD_PUBLIC_KEY`, `DISCORD_CLIENT_ID`, `DISCORD_TOKEN` and `CB_EVENTS_URL`. No schedule was configured. Binding values were not inspected.
- A read-only D1 schema query confirmed `fighters`, `guild_settings`, `challenges` and `matches` match the baseline schema. The README's database creation instructions are stale.
- The Worker verifies signed Discord interactions and implements registration, profile, challenge acceptance/decline, automated combat, theme changes and rankings. The global command job succeeded on [the audited revision](https://github.com/milesgoeswildtv/Crashout-Guest-List/actions/runs/44875279073). Neither that run nor the deployed version establishes live gameplay or mobile QA.
- The baseline's four unit tests pass. Coverage excludes D1, signed interaction flows, and deployment. The existing engine uses sequential attack order, random tie-breaking and `Math.random()` by default. Claiming a challenge and recording its result are separate writes. Theme updates have no runtime permission check. The fight response can exceed Discord's message-content limit.
- The repository contains three narration themes and no character assets, tournaments, shop, ledger, manual rounds or proofs. The Discord Entry Point is preserved by the existing registration script.

Implementation order follows the manifesto. Reuse the Worker, D1 binding, Discord app, command entry points and theme keys. Add migrations for player and combat records, then wire Discord presentation and proof verification. Build tournament advancement, competitive records, the economy and asset integration on top of those records. Validate on isolated local D1 before any remote changes.
