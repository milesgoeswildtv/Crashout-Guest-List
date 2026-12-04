# Guest Møtiøn Engine · The Pixel pilot

The first HIGH attack, **ALT + DELETE**, is a four-second, editable Blender experiment. It has a separate rigid keyboard and a fixed master camera. The rendering and export checks can run locally without paid software or animation APIs. Artistic approval is pending. The current stage is the first-attack review gate in the master directive.

## Open the pilot

In the portable package, open `review.html` beside the other folders or play `11_GAME_READY_EXPORTS/HIGH-review/review.mp4`. The review controls include frame stepping, speed selection, looping, event jumps and a same-frame effects comparison. Open `03_CHARACTER_MODEL/THE_PIXEL_experimental.blend` in Blender for the edit rig, timeline markers and full-size render settings.

The VFX collection is called `VFX | pixel.keycap-fragment`. Enable it in the Outliner to review the independently animated fragments. The original illustration is stored in `01_MASTER_REFERENCE`. The original contains a phone. The keyboard in the pilot is a separate model based on the signature-weapon brief. The character geometry and applied materials were built without sampling the JPEG as a character texture.

## Phase A · What ran

| Approach | Observed result | Production tradeoff |
| --- | --- | --- |
| Supplied planar mesh and texture | Imported both GLBs into Blender 4.3.2. Each supplied 51 bones and four clips. The Pixel mesh had 1,115 vertices and used the isolated source image as its texture. Supplied renders were inspected alongside the original reference. | Keeps dense lines and surface detail at the reference angle. The flattened input leaves hidden anatomy, weapon articulation and major rotations unresolved. Retain its naming and event intent. |
| Reconstructed geometry with skinned fabric and layered materials | Built and rendered Pixel with separate head, skin, hair locks, deforming sleeves and stockings, facial shape keys, anchored boot IK, and a machined keyboard assembly. | Native editing and repeatable motion are feasible. Sculpting and painting effort determines likeness. The initial model has a toy-like finish and simplifies facial planes, cloth relief and hair detail relative to the approved illustration. |
| Authored corrective drawings or additional pose geometry | Candidate for repairing the close-review loss of likeness and the windup silhouette. Requires neutral turnaround and expression studies on the handoff below. | A hybrid can retain the fixed-camera Blender solve while introducing approved contour and material revisions. This correction pass still needs to be rendered and reviewed. |
| Pre-rendered mobile delivery | Generated RGBA frames, paged atlas, APNG, GIF, transparent WebP and an H.264 review encode from the same evaluated poses. Browser review uses lightweight video. | A single optimized WebP can use the current game asset path after approval. A live GLB renderer would need its own memory, thermal and WebView profiling before selection. |

The tool chain is Blender 4.3.2 (GPL), Python, Pillow (HPND), and the installed FFmpeg build with libx264 support for the MP4 review encode. This uses local installed tools. The visual game assets are separate from tool licenses. The tool chain does not depend on an animation service.

## Build and export

From this directory or from the package's `SOURCE` directory:

```sh
blender -b -t 3 --python-exit-code 1 --python build.py -- ./out --height 640 --frames all --fast
python package.py ./out/rgba-640 ./out/review --review --atlas-size 2048
python verify_exports.py ./out/review
blender -b -t 3 --python-exit-code 1 --python build.py -- ./benchmark --height 3840 --frames 0,70,76
blender -b -t 3 --python-exit-code 1 --python build.py -- ./master --height 3840 --frames all
python package.py ./master/rgba-3840 ./master/package
```

The last two commands are for a full archival render. Each sample evaluates Blender curves and IK. Frame 240 is the recovery boundary. The exported interval is frames 0–239 at 60 fps, yielding exactly four seconds. GIF previews use 20 fps and limited alpha, WebP candidates use 30 fps, and APNG, frame ZIP, atlas and MP4 preserve the 60 fps review timing. One 2160 × 3840 portrait frame fits on each 4096 master atlas page. Allocate storage accordingly. The original JPEG is 1024 × 1536. The 4K samples rasterize new geometry and material colors. They do not establish native 4K hand-painted texture detail.

The full-size evidence is a three-frame benchmark. The samples took 23–35 seconds each on this machine. At the median sample time, a single 240-frame 4K render would take about 105 minutes before packaging. The complete 240-frame pilot sequence is a 360 × 640 review proxy with 225 distinct image samples, including the final hold. See `4k-benchmark.json` and `articulation-and-render-qc.json`. The validator checks RGBA, sample numbering, exact dimensions, evaluated motion and silhouette contact with the canvas edges. Separate per-frame measurements report IK errors. A grip-target residual measures where the bone terminates in space. It does not prove the fingers wrap the prop correctly or that surfaces never intersect.

## Phase B–D · Design and review

The silhouette retains the punk-gamer hairstyle, magenta dye, headphones, choker and layered jewelry, oversized graphic hoodie, pleated skirt, striped stockings and platform boots. The separate keyboard includes an independent transform, two hand targets, a trail pair, an effect origin, exposed switches, distressed edges and individual rigid caps.

The left foot stays planted while the right foot steps into the strike and re-centers during recovery. The pose trajectory loads weight into the windup, drives through an upward keyboard swing, checks the prop after follow-through and settles into the opening stance. Hair and skirt have secondary controls. Facial acting currently consists of head/eye presentation and a mouth shape key. Finger silhouettes are shaped for the two-handed hold. A complete finger-control rig, two-way weapon transfers and larger facial expression range still need production art and rig work.

The focused stress checks identified an early wrist reach error and a boot roll error. The revision changes the windup geometry and timing and gives the planted boots a world orientation constraint. Use the visual plate and playback to review shoulder-to-sleeve continuity, grip silhouette, mouth shape, occlusion and recovery as separate artistic checks. The striking board occludes part of the face near peak. The profile reads more like a modeled figure than the original detailed streetwear illustration. This is an art pass to resolve before completing the other three clips.

## Precise art handoff for the next pass

Supply **one approved Pixel model sheet**, followed by layered production art:

- Draw the same adult face, build, hairstyle, skintone, piercings, headphones and outfit from the supplied reference. Use aligned orthographic front, back and side neutral views with the arms lowered about 25 degrees and the legs hip-width apart. Add a front three-quarter head close-up and an impact three-quarter pose, both at the fixed production camera. Remove the reference phone for gameplay. Keep the keyboard design separate.
- Provide 2160 × 3840 transparent PNG plates or an editable layered Krita file at that dimension. Align the heel line and crown across front, side and back. Use editable layers named `FACE_neutral`, `FACE_smirk`, `FACE_exertion`, `HAIR_front`, `HAIR_back`, `HOODIE_shell`, `SLEEVE_L`, `SLEEVE_R`, `SKIRT_shell`, `STOCKING_L`, `STOCKING_R`, `BOOT_L`, and `BOOT_R`. Keep the black and dyed strands separable at their roots. Give shoulders, elbows and knees overlap inside the adjoining garment so bends can be redrawn without visible gaps. These are reconstruction guides and paint layers, not detached playback sprites.
- Supply front, rear and edge studies of the worn mechanical keyboard at the same scale, including the missing caps and switch positions, and a close study of both hands contacting its rear grip strips. Identify `HAND_L_WEAPON_SOCKET`, `HAND_R_WEAPON_SOCKET`, `WEAPON_TRAIL_START` and `WEAPON_TRAIL_END` directly on the study. Include neutral and impact contact poses with the fingers visibly wrapped around the casing.
- Rework the pilot's smooth dress and boot surfaces into a drawn cloth and leather treatment with illustrated creases. Preserve contact edges around the sleeves and correct the face and hoodie pattern under torso twist. Deliver editable source rather than pre-baking glitch into the color layers. Review the HIGH silhouette with all effects disabled before approving the model.

## After HIGH approval

`contract.json` holds the 9:16 master target, category names and event types. `pixel-high.json` defines timing independently of damage. The IDLE, MID and LOW clips wait for artistic approval of this HIGH pass. The Mini App still owns only presentation. Its catalog maps asset keys to `slot-06`, and its arena mounts an attack clip from server-resolved exchange data. The existing replay interval advances faster than four seconds, so approved four-second assets need presentation-only timing coordination in an isolated staging build. Keep authoritative combat, existing move strings and Telegram asset references out of this art pilot. The WebP in the kit is an experimental delivery candidate. Device runtime performance remains unmeasured.

## Second Guest entrance test

`lighter_guest.py` applies the same deformation hierarchy, rig helpers and camera contract to the supplied fighter wearing shades and holding a brass lighter. The bind pose, skin weights, clothing and hand geometry are specific to this reference. The lighter case is attached to the left hand bone. The lid has its own hinge control, and the flame and dangling tag have independent tracks. The right boot steps into guard while the left one stays planted. The final guard has its own wrist and elbow pose.

```sh
blender -b -t 3 --python-exit-code 1 --python lighter_guest.py -- ./out/lighter
python lighter_review.py ./out/lighter/rgba ./out/lighter/articulation-qc.json ./out/lighter/review
```

The comparison video overlays the skeleton using the evaluated Blender bone locations projected through the render camera at each frame. The playable render is a 360 × 640 proxy at 60 fps, with 240 frames. The native project retains the 2160 × 3840 render settings. This entrance study remains on the experimental branch. The jacket and face are simplified sculpted interpretations of the detailed reference, with garment folds and skin finish still open to art direction.
