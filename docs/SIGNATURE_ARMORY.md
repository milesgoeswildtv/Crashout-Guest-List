# Signature Armøry implementation report

The Guest Łist Worker serves the 12 signature families from `assets/signature-armory.json`. Each record maps the request ID to the existing Generation II fighter ID, a permanent weapon ID, a mutable display name, equipment sockets and supported visual states. The Network migration seeds these same identities. Add future families to the game registry and deliver a corresponding Network migration. Archived fighters and existing match records keep their IDs.

## What changed

| Area | Runtime behavior |
| --- | --- |
| Combat | Existing HIGH, MID and LOW resolution and replay data drive presentation. Equipment frames have no damage, reach, timing or collision input into the combat engine. |
| Rig | The Mini App composites PNG pieces on the fighter's unmirrored frame before the existing stage mirroring. Separate hand, wrist, forearm, foot and ankle anchors support fitted or paired equipment. Normalized chain segments, detached projectile sprites, effect origins, rest and companion command anchors use the same frame coordinate system. |
| Playback | For a sheet, tracks use the sheet frame index. For still artwork, the renderer plays an authored 24 fps overlay against the existing fighter or an optional approved clean plate. A resolved move starts a clip. Recovery frames lead back to idle. Interrupted clips cancel their render callback and deadline. Layer decode failure returns to the underlying fighter. Companion and transient sprites exist only in the active canvas pose. |
| Accounts | Network store sessions use existing Supabase authentication. The existing destination link service exchanges a ten-minute link code presented inside an authenticated Guest Łist session. Local development identities cannot link. The game uses a Guest Łist-scoped adapter credential. |
| Store and persistence | The central store supports character skins, weapon skins, combat VFX and bundles. Existing Network wallet, purchase, receipt and entitlement records fund purchases. Prices and limits come from the database. A successful equip changes one Network loadout slot. The single dog-tag equipment selection resolves its tags, chain, dog and portrait together. Bundle purchases snapshot the included IDs in the existing inventory record. |
| Defaults | An empty slot resolves the approved default revision when available. Without separate weapon art, the existing fighter artwork is the visual fallback. Existing local character outfits remain usable. The game reads the network outfit when selected and the fight's existing skin otherwise. |
| Historical fights | The first successful presentation lookup for each Generation II participant is frozen in D1 and reused on subsequent views and replays. Old fights lack a historical Armøry selection before their first lookup. An unavailable adapter returns the built-in look and can retry later. |

## Authoring a package

A ZIP contains a `manifest.json` and its referenced PNGs per cosmetic. A collection ZIP can contain multiple package directories. Run with Python and Pillow. The demonstration command writes a new archive of explicitly labeled development fixtures for all twelve fighters.

```sh
python generation-ii/tools/armory_dev_collection.py /tmp/armory-dev.zip
python generation-ii/tools/import_armory.py /tmp/armory-dev.zip /tmp/private-review --asset-base https://assets.example.org/armory --check
python generation-ii/tools/import_armory.py /tmp/armory-dev.zip /tmp/private-review --asset-base https://assets.example.org/armory
```

The importer validates the complete collection before installing revisions, checks decoded pixels, PNG dimensions and transparency, validates roles, frame ordering, fighter compatibility and linked components, and refuses occupied revisions. The private staging directory contains locally viewable PNGs, normalized catalog and revision JSON, and a transactional `stage.sql` per revision. Running that SQL as a trusted operator creates a draft. Development fixtures cannot advance to approval. Keep staging outside publicly served directories.

Use the development collection generator for executable examples of the package structure. A production package supplies a stable cosmetic ID, asset version, owner, family, collection, rarity, description, display name and acquisition method. An included cosmetic needs no product. A purchase references an existing inactive Network product UUID with a matching item key and a per-player limit of one. The `default` acquisition method designates the free fallback. Explicit compatibility lists additional fighters. A shared package must be visually approved on each of them. Bundles list previously published component IDs.

### Attachment tracks

Supply separate tracks for each supported outfit and each of `idle`, `HIGH`, `MID` and `LOW`. A frame contains named sockets, drawable pieces and optional visual events. Socket transforms use source-frame normalized x and y, degrees and uniform scale. Each piece has a PNG role, socket, local transform, width and height. Rotation and local offsets compose with the parent socket. Author evaluated positions from the existing rig. In the Blender pilot, the two hand origins are `HAND_L_WEAPON_SOCKET` and `HAND_R_WEAPON_SOCKET`. The wrist controls are `L_WRIST_IK` and `R_WRIST_IK`. The ankle controls use the same L/R convention. Supply projected origin positions for the chain, projectile, effect and companion where required by the asset.

Two-handed bat contact is authored in the body poses. Independent L/R transforms carry blades, gloves, shoes and gauntlets. A flexible piece supplies a list of local points and the renderer draws the linked segments between them. Use separate PNG roles for smoke, fire, venom, drip, currency bursts and card trails. Each frame can replace the pose or use named `state`, `emit`, `projectile`, `extend`, `return`, `companion_enter`, `companion_exit`, `recover` and `cleanup` events. The importer compiles these into complete frame poses. Preserve the last recovery pose through the intended clip duration. Approved independently moving animals can switch pose sprites frame by frame.

## Release dependencies

1. Apply the two Network migrations in order, in separate transactions. Apply the Guest Łist D1 migration before enabling the adapter. Deploy the Network functions and Worker through their existing release processes.
2. Configure the Worker with `ARMORY_FUNCTIONS_URL` ending in the Network Supabase functions root and a private `GUEST_LIST_ADAPTER_KEY`. Configure its SHA-256 digest as `CRASHOUT_GUEST_LIST_ADAPTER_KEY_SHA256` in Network Functions. Validate the existing destination-link flow in staging before marking the Guest Łist integration ready. The new DB row starts disabled. Existing Discord and Telegram sessions continue to work.
3. Supply approved equipment PNGs, outfit-specific motion and socket tracks, compatible previews, thumbnails and private review assets. Supply clean character plates or aligned sheets wherever a weapon is baked into the existing artwork. Animated WebP/GIF clips lack reliable individual frame indexing in this renderer. Use aligned sprite sheets for attachments that must track moving bodies frame by frame. Final fit, facing direction and companion motion require visual review against the approved art.
4. Move a verified draft to reviewed, then approved. Place the approved revision's PNGs at the immutable versioned URLs in its manifest, verify the URLs, then advance to published. Activate a priced product only after the matching catalog revision is published. Currency code, balance provisioning and prices follow the Network's existing trusted process. There are no new currency grants, payment integrations or final artwork in this change.

## Verification

Game tests cover all twelve mappings and the existing combat, payout, match, roster and skin behavior. Python tests exercise private staging, malformed collections, traversal, incomplete companion packages, duplicate revisions and release-state rejection. Playwright verifies the existing arcade, outfit persistence and interruption of a temporary companion image on desktop and mobile Chromium. Network SQL tests exercise draft visibility, ownership, incompatible equips, duplicate purchases, server pricing and balance protection, account isolation, three independent slots and atomic linked component reads. Store browser tests exercise family filtering and the existing poker storefront. The SQL integration run used isolated PostgreSQL via PGlite with the relevant historical tables and RPCs and synthetic accounts. Live account linking, a real wallet purchase, production CDN assets and device-specific art approval remain release checks.
