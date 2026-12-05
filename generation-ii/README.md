# CRASHØUT GUEST ŁIST · Generation II

This directory is the isolated Gate A production workspace. The structured roster contains the twelve fighters from Killeя Amøng Us, with the source variants and original game pieces recorded separately from Guest Łist's equipment choices.

## Review the twelve masters

The Gate A gallery contains a Default master and a Killer variant for each of the twelve fighters. Choose a master revision to see it alongside its matching source card. John Wick's two full-body candidates are on hold while his replacement equipment awaits confirmation. The gallery carries earlier versions recorded in the manifest. The PNG bundles and roster sheets are available for both looks.

Sam keeps the 5–6 cm closed brass lighter, gold-card hood and cap, face, and upper layers. His standard R01 and R02 artwork remain in the review history. R03 places the R02 pixels into the shared roster frame. Each art hash, equipment sizing basis, and visual QA observation is in [the roster manifest](manifests/roster.json).

## Review workflow

1. Open the built `Generation-II-Review.html` in a full browser. Select a fighter and switch between standard, killer, equipment, and dossier references. Click the art to magnify it.
2. Select a master revision, toggle the transparency grid, and inspect the appearance and scale. A pending status indicates that a human identity review is still needed. The gallery records approval only for a concrete revision with passing automated checks.
3. Save the decision and a note. The gallery adds a dated history event against the art's SHA-256 fingerprint. Decisions persist in that browser. Export the review JSON to preserve or share it, then import it to merge valid history on another browser. The self-contained HTML and its previews work without an account.
4. Produce edits as a new, numbered PNG revision. Keep existing files and approval history intact. Record why the new artwork was generated, the source references used, and the scope of any reconstruction. An imported decision can only attach to an exact, present image hash. Preserve all approved candidates as the archive grows.

## Rebuild the gallery

Keep the read-only copies of the three supplied folders together, using exactly these names: `Suspect Cards`, `Suspect Graphics`, and `Game pieces`. The roster manifest pins each asset's original location and Dropbox content hash. These originals stay outside the Git tree. The build checks all hashes and embeds WebP review previews in the portable HTML.

```sh
python generation-ii/tools/build_review.py \
  --sources /path/to/read-only-sources \
  --output /path/to/Generation-II-Review.html
```

The builder needs Python and Pillow. For a local web review, serve the output directory on a loopback port using `python -m http.server --bind 127.0.0.1 8747`. The gallery does not require the Worker, Telegram, Discord, a login, or the original game. Only **Open original** goes to Dropbox.

```sh
python generation-ii/tools/frame_master.py native-art.png generation-ii/characters/fighter/masters/fighter-standard-r02.png
python generation-ii/tools/package_masters.py /path/to/output
python generation-ii/tools/package_masters.py /path/to/output --skin killer
```

The shared 1152 × 1728 canvas adds transparent space to the native 1024 × 1536 artwork. The framing tool translates the source pixels without resampling, anchors the soles to row 1624, and refuses to overwrite a revision. For poses with a low prop, specify the exact source foot row with `--foot-y` and the stance center with `--center-x`. This padding preserves the artwork's original detail. A new native illustration remains a separate artistic revision.

## Production specifications

- Store a single full-body character as a lossless RGBA PNG. Keep a 2:3 frame, fixed level camera, consistent slight screen-right three-quarter orientation, and a restrained standing pose. Keep both hands, equipment, head and soles readable.
- Use a nominal 94% ground line measured from the top at the standing sole. The Gate A review band is 90–97%, with at least 3% clear bounds on all four sides. Derive a normalized foot pivot at Gate B. Preserve common scale, ground and pivot across the animation set.
- Record true native dimensions. Prefer 2048 × 3072 or higher when the generation tool renders that natively. Preserve native files without upscaling solely for reporting a larger master.
- Run image checks for visible bounds, aspect ratio and actual alpha. Review semitransparent edges against both checker and solid color. Record all thirteen visual criteria in the Gate A decision, including anatomy, recognizable face and distinctive silhouettes. Use any pixel scale measurement as a projection check and approve actual centimeters against the separate orthographic equipment study.
- After Gate A, use joint-overlap artwork, independent equipment, clean anatomy under clothing, and pose-specific corrections. After Gate B, author individual IDLE/HIGH/MID/LOW and independent VFX. The editable animation contract already supports 2160 × 3840 RGBA, 60 fps, 240 sample frames, four seconds and the four clip keys. Master stills and animation renders have different aspect ratios by design. Convert framing via the character-specific camera and anchor.
- Only after Gate C, add staging derivatives to the local asset registry. For any rollout at Gate D, verify mobile and desktop positioning, local clip lifecycle, privacy of unsettled picks, synchronized visual effects and historical fighter lookup.

See [the technical audit](documentation/TECHNICAL-AUDIT.md) for the existing systems, limits and implementation decisions.

See [the skin selection and animation guide](documentation/SKINS.md) to run the local game with both looks and register future skins and motion assets.
