# Implementation log

## 2026-12-05

- Adapted the twelve Generation II Killer cards as separate lossless art revisions. The isolated game catalog builds versioned runtime art for each look and the review gallery retains the history and approval status of each image.
- Stored skin preferences per player and fighter. Queue and open invite tickets retain the chosen look, and each fight records both appearance IDs alongside the existing combat inputs. The dossier, versus screen, combat screen and replay resolve animation clips from each recorded skin. Generation II is opt-in for the Mini App and Discord.

## 2026-11-24

- Added the 16 supplied idle animations from the Dropbox roster folder as transparent, versioned WebP files. Frames keep their original timing and share a single crop per clip. The fighter dossier and arena use the same player for idle and authored action clips, keyed to the server's resolved exchange in a live fight.

## 2026-11-23

- Added the 21-fighter roster from the numbered move handoff. Entries 01–10 use existing `slot-01` through `slot-10` IDs. Existing D1 selections and fight references resolve without a migration.
- Added the roster picker, move details, matchup cards and longer private move buttons. MED appears in Discord and MID remains the stored combat position. Suggested effects and draft prop descriptions are presentation metadata.
- Imported 18 static artworks from the approved source folder. Cloudflare serves content-versioned WebP portraits and full bodies. The Dealer's SVG is the source for both of his rendered images. The remaining fighters keep a complete text and button interface while art is pending.

## 2026-11-21

- Reused the audited Worker, D1 binding, existing Discord endpoint contract and global Entry Point. Kept the legacy tables and existing fight histories. New callouts and legacy pending challenge buttons transition through the shared combat engine.
- Interpreted damage columns as damage dealt. The manifesto supplies two contradictory entries for the MID versus LOW pairing when the players are reversed. The implemented cycle uses LOW over MID and gives the winning position 50 in either orientation. Unit tests assert all nine cells and simultaneous health changes.
- Took a rules snapshot per fight. D1 conditional updates lock each manual pick exactly once. Inserting a unique round applies the new health and state in the same transaction. A scheduled sweep recovers rounds whose two picks were committed before an interruption and settles deadlines. Automated matches persist a cryptographic commitment before exposing a separate Run fight control.
- Used D1 transactional triggers for currency changes. Credit balance changes flow through ledger records. Accepting a wager reserves both stakes and settling or cancelling the fight posts payouts or refunds in the same database write. Credit giveaway prize pools reserve the organizer’s credits when published. The recorded approval of non-cash sponsor items leaves delivery with the sponsor.
- Used a seeded single-elimination bracket with first-round byes, an optional third-place fight, and idempotent claims on each bracket node. A draw or cancellation requires a sponsor or administrator replay. Rankings count one non-tournament competitive result per unordered pairing per UTC day. Legacy match rows participate in rankings.
- Separated server administrator and sponsor event permissions from cross-server balance, moderation and catalog permissions. Critical writes affect only the intended server or use an explicit global operator binding.
- Fixed the repository ignore file, which contained literal newline escapes and did not ignore local secret files or Wrangler state. Added a package lock to make local and CI installs reproducible.
- Created an isolated Worker Preview under the existing Worker after checking that no preview existed and that the only existing game D1 database was production. Preview writes use `crashout-guest-list-preview`. Preview smoke payloads use synthetic users and a temporary signing key. The preview has no Discord bot token. The two Preview D1 aliases are explicitly configured for the isolated database, including the alias supplied by the existing dashboard Preview base configuration.
- Made production command registration a manually dispatched main-branch workflow so the Worker and schema can roll out before the new slash commands appear.
