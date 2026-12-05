# Generation II skins

## Play in isolated development

The 12 Generation II fighters each have a Default and Killer look. Select a fighter in Guest Łist, use the Skin buttons to preview the two looks, and equip a look. The equipped skin is remembered independently for each fighter. The same account's selection is shared with the Discord roster where the Generation II preview flag is enabled. Discord uses its native skin select menu and shows the equipped art in fight cards and move panels.

Use a fresh local or isolated staging D1 database for development. The switches are independent for the two interfaces.

```sh
npx wrangler d1 migrations apply DB --local --persist-to .wrangler/gen2-skins
npx wrangler dev --local --var MINIAPP_DEVELOPMENT:1 --var MINIAPP_GENERATION_II:1 --persist-to .wrangler/gen2-skins
```

Open `http://localhost:8787/arcade/index.html` and choose a local player. The optional `DISCORD_GENERATION_II=1` flag exposes the roster and skin picker for a separately configured staging Discord application. The verified signed Discord route stays the same. Configure a staging signing key without adding secrets to the repo. Existing Discord commands are still usable, with no changes needed to their definitions.

The shared migration adds D1 preferences keyed by player and fighter, a skin reference for each match side, and skin snapshots on queued fighter choices and open invite codes. Manual and automatic results keep using the same characters, move categories, mathematics, privacy rules, and proof inputs. Historic matches get Default when the migration adds the columns. The Arcade Generation II catalog keeps old fighters available for historic rendering and limits new choices to the active generation's 12 fighters.

A direct challenge captures both looks when the pending match is inserted. An open invite captures its owner's skin on issuance and the acceptor's skin when claimed. Arcade queue tickets capture the selected skin when the player queues. The matching write checks that these choices remain current in the queue. Scheduled tournament fights capture skin choices when each fight is formed. Equipment changes during a bout never alter its recorded looks.

## Extend the catalog

Look registration is keyed by a stable skin identifier rather than an enum. The Default art uses the current standard revision. The Killer art uses the current Killer revision. Add a new named entry under the fighter's `skinRevisions` object, with a distinct stable identifier, label, immutable framed master revision, and content hash. An existing preference falls back to Default if its art entry is retired. Keep historical skin keys and rendered assets when replays need them.

Use `generation-ii/tools/frame_master.py` for an exact matching 1152 × 1728 master canvas with the shared ground line. The lossless PNG is in the production workspace. The build tool writes separately versioned WebP portraits and body renders to `public/roster/gen2` at up to 246 × 246 and 500 × 750. The mobile game selects art per side and does not load a sheet of every fighter.

```sh
python generation-ii/tools/export_arcade_skins.py
python generation-ii/tools/package_masters.py /path/to/review --skin killer
python generation-ii/tools/build_review.py --sources /path/to/originals --output /path/to/review/Generation-II-Review.html
```

The artwork gallery lets reviewers choose a Default or Killer revision against its matching source card. John Wick retains a Gate A equipment hold on his Default and Killer art. The staging body appearances can still be inspected.

## Animation compatibility and remaining production work

A skin shares its fighter's pose rig and choreography. The body articulation, costume geometry, and independent props must be reconstructed and approved for each look. Hair, the rabbit hood, long coats, loose cloth, watches, and chains may need different secondary controls. Keep the existing `guest-humanoid-v1` skeleton and named sockets, and match the camera, scale, common floor baseline, facing, impact markers, stance and recovery across all looks. Separate asymmetric facing renders or a specific mirror approval preserve prop handedness.

`manifests/arcade-animations.json` registers optional runtime clips per fighter ID and skin ID. Each entry names the exact master revision and shared rig. Use `idle`, `HIGH`, `MID`, and `LOW`; the UI displays MID as MED. The same resolved combat category selects the clip for the skin locked to the fight. A look with a missing or failed clip shows that look's idle or still art. Reduced motion and Data Saver continue to show still art. No clip from another costume is substituted automatically.

Example structure for real renders after approval:

```json
{
  "version": 1,
  "rig": "guest-humanoid-v1",
  "fighters": {
    "sam": {
      "killer": {
        "rig": "guest-humanoid-v1",
        "artRevision": "K01",
        "mirrorSafe": false,
        "clips": {
          "idle": {"kind": "webp", "src": "/roster/gen2/sam/killer-idle.ART_VERSION.webp"},
          "HIGH": {"kind": "webp", "src": "/roster/gen2/sam/killer-high.ART_VERSION.webp", "durationMs": 4000}
        }
      }
    }
  }
}
```

The example paths are illustrative. The exporter requires an existing file with matching costume prefix and format. Attack loops and recovery must be reviewed before a release. A sprite sheet can also register explicit frame, column, dimension and fps values within the current Canvas renderer's limits. The staging catalog currently contains still artwork for both looks. Motion has been tested with injected fixtures for all four positions. Real rigging, clip rendering, long-clip replay pacing, facing and device performance remain production and release gates.

## Checks

```sh
npm test
npm run test:mini:e2e
MINIAPP_TEST_GENERATION_II=1 npm run test:mini:e2e -- --grep 'Generation II'
```

## Cloudflare release targets

The production Discord Worker enables `DISCORD_GENERATION_II` and uses the existing production D1 binding. The Telegram bot's existing Mini App URL uses the separately bound Cloudflare Preview. That preview enables `MINIAPP_GENERATION_II` and tracks `codex/telegram-mini-app`. Update that branch to the merged release commit to ship to the installed bot without changing BotFather or OAuth URLs.

Apply `0007_miniapp.sql` and `0009_fighter_skins.sql` where they are pending before either deployment. Migration `0008_network_sign_in.sql` is tracked by a separate branch. The release offers both looks with still artwork. Character rigging and animation approvals remain independent of the skin picker deployment.
