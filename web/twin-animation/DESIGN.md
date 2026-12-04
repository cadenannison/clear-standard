# Twin Theatre — design sheet

> Copied from `~/skills/diorama/templates/DESIGN.md` and filled before modelling.
> Educational-only blocks, vehicle/queue/combat/mechanism sheets are deleted:
> this is a narrative scene and none of those features were requested.
> Every number below lives in `src/config.js`; this sheet and that file must agree.

## Profile and hard acceptance

- `sceneProfile`: **narrative**. The brief is a staged scene for a pitch title slide, not an explanation of a mechanism.
- `uiMode`: **none**. The deliverable is a GIF/MP4 loop; the page carries no DOM text. Free orbit (`templates/orbit.js`) is still wired, with no visible controls.
- `representationMode`: real-subject (a stylised, toy-scale operating room).
- `assetStrategy`: **authored-only**. User wording: "all characters and props must be original. No logos, brand names or recognizable characters." That is an explicit original-geometry request, so the Model Sourcing Gate is answered by the brief; no models are downloaded.
- Major-role plan: every role (room, table, lights, monitors, IV pole, cart, tray, stool, cast) is hand-built from primitives in `src/scene/*.js`. The cast reuses the skill's own clothed rig (`templates/peopleModel-street.js`, MIT, same author as the skill), extended with a scrub cap and mask.
- Asset licences: no third-party assets. Fonts are the browser's generic `monospace` drawn into canvas textures at runtime.

### Occupied space and actions

- Static parcels (final): table x ±1.05, z ±0.28 (+ drape 0.10); Mayo stand at (1.76, −0.46); cart (−2.5, −1.3); IV pole (−1.32, 0.98); vitals stand (−2.3, 0.8); stool (2.15, 1.55); door on back wall at x 2.45 with its 2 m threshold clear. Exact values: `src/config.js`.
- Actors never translate their root: all four staff stand on fixed marks and act with arms, head, torso and weight shift. Mark spacing ≥ 0.75 m between any two staff roots.
- Hands are solved by a two-bone IK (`src/scene/ik.js`) to explicit world targets, so contact frames are measured, not eyeballed.
- Intended contacts: nurse right palm ↔ instrument (1.15–2.45 s, 7.70–9.05 s); surgeon B right palm ↔ instrument (2.20–7.95 s); instrument base ↔ Mayo tray top (0–1.15 s, 9.05–10 s); patient back ↔ table pad; drape ↔ patient/table.

## Premise

**An operating room** + **a surgical team operating in a steady rhythm** + **a cyan scan line sweeps the room and turns it into its digital twin** + **the twin overlays live data tags, then dissolves back into the real room, still mid-operation.**

- Archetype: home/shop/workshop router row adapted to a clinic interior ("If the router misses": produces = surgery; operators = surgical team; interruption = the scan; consequence = the room briefly reveals its data twin).
- Assumption line: interior cutaway OR, 10.0 s seamless loop, 4 staff + 1 patient, 6.6 × 5.4 slab, 64 colours, pixel preset, 1600 × 900 export at 20 fps.

## Render Preset and Style Confirmation

- Gate: answered in the brief — "the fixed post-process pass (palette snap, ordered dither, ink contour, nearest-neighbour upscale)". That is the Classic Pixel contract.
- Preset: **`pixel`** (Classic Pixel Art), `templates/post.js` copied unchanged.
- Colour family: soft mint/teal scrubs and equipment, white and light-grey walls/floor, warm white lamp light, small red/orange pops on monitor screens. Twin overlay: deep navy bodies with cyan feature edges and a cyan point cloud.
- Paper/background: white page, no plinth, slab cut-out.
- Camera: free orbit wired, deterministic hero reset, no auto-spin.
- Decision receipt: **Classic Pixel Art · authored-only · narrative · no UI**.

## Camera Side

- Reset hero angle: azimuth 45, elevation 33, fov 20.5; fillX 0.86, fillY 0.88.
- Subject scale: **0.86** — camera-only pull-back so the slab sits centred with ~20 % more paper for a title overlay.
- Interior cutaway: camera-side walls (+X and +Z) omitted; back walls at x = −3.3 and z = −2.7, 3.0 m high, 0.16 thick.
- Render buffer: 1× CSS (1600 × 900 export viewport); `image-rendering: pixelated`.
- Slab: 6.6 × 5.4 × 0.42 (hx 3.3, hz 2.7); deck y 0. First pass at 11 × 8.5 left the cast tiny; shrunk twice.
- Hero face: the table, viewed from its +Z long side; surgeons A and B stand on the far (−Z) side so their faces read.
- Tall landmark: twin surgical lights on an articulated wall boom from the back wall.
- Foreground prop: rolling stool at the near-right; mid-ground: IV pole and vitals monitor at the left.
- Never occluded: the instrument handoff at the table's foot corner, and the vitals monitor screen.

## Cast Sheet

| Role | Silhouette feature | Locomotion | Action | Reaction | Exit / residue | Signature prop |
| --- | --- | --- | --- | --- | --- | --- |
| Surgeon A (lead) | loupes, navy cap | fixed mark, weight shift | works the field with both hands | glances at vitals monitor 2.0–3.4 s | returns to work; the room's twin data persists in the tags | loupes |
| Surgeon B (assist) | mint cap, mint mask | fixed mark, weight shift | receives instrument 2.2 s, uses it, hands it back 7.7 s | small nod on receive | instrument back on tray 9.05 s | instrument |
| Scrub nurse | teal cap, pale mask | fixed mark, torso turn tray↔table | picks from tray 1.15 s, passes 2.2 s, takes back 7.7 s, sets down 9.05 s | step-back lean after release | instrument count restored on tray | Mayo tray |
| Anesthetist | orange cap tie | fixed mark at head end | hand on airway, checks cart | head turn to monitor with beat | — | anesthesia cart |
| Patient | drape and ether screen | none | ventilated breathing (k = 5) | — | — | drape |

## System Sheet

- Loop length: **10.0 s**, every periodic motion uses `sin(k·2π·t/10)` with integer k, so t = 10 ≡ t = 0.
- Systems:
  1. **Vitals monitors** (3): scrolling ECG at 72 bpm (12 beats per loop), pleth trace, pulsing heart glyph, HR/SpO₂/BP readouts.
  2. **Surgical lights** (2 heads): warm lens, soft halo, light pool on the drape; gentle glow breathing (k = 2).
  3. **Room scanner** (wall puck, left wall): engage 3.35 s → sweep 3.6–5.6 s → hold → restore sweep 7.0–8.6 s → settle.
  4. **Digital twin overlay**: navy body + cyan feature edges + cyan point cloud, shown only between the scan front and the restore front; floor/wall grid; five data tags.
- What changes: the instrument travels tray → nurse → surgeon B → nurse → tray; the room is twin for ~1.4 s fully, then restored.

### Shot / Event Count

| System | Events | First at | Last at | Proof frame |
| --- | --- | --- | --- | --- |
| Instrument handoff | 4 contacts (pick, pass, return, set down) | 1.15 | 9.05 | `qa/shots/*-handoff.png` |
| Scan sweep | 1 sweep + 1 restore | 3.60 | 8.60 | `qa/shots/*-scan.png` |
| Data tags | 5 pop-ins / 5 pop-outs | ~4.0 | ~8.4 | `qa/shots/*-twin.png` |
| ECG | 12 beats | 0.0 | 10.0 | every frame |

## Beat Sheet

| Time | Beat | Camera proof |
| --- | --- | --- |
| 0.0–1.1 | 1 idle: breathing, weight shift, ECG scroll, lamp glow | `idle` 0.6 s |
| 1.15–2.6 | 2 nurse picks instrument, passes it to surgeon B (contact 2.2); surgeon A glances at the monitor 2.0–3.4 | `handoff` 2.25 s |
| 3.35–5.6 | 3 scanner engages, cyan scan line sweeps left → right | `scan` 4.6 s |
| 5.6–7.0 | 4 whole room is the digital twin; five data tags float over their anchors | `twin` 6.3 s |
| 7.0–8.6 | 5 restore line sweeps, tags shrink away, room returns to normal | `restore` 7.8 s |
| 7.7–9.05 | instrument handed back and set on the tray | `return` 8.8 s |
| 9.05–10.0 | quiet seam back to the idle pose of t = 0 | `seam` 9.9 s vs 0.0 |

## Hero Objects

| Name | Type | Parts | Construction layers | Story detail | Contact |
| --- | --- | --- | --- | --- | --- |
| `orTable` | service station | ~30 | foot plate + casters, column + bellows, top frame + rails, pad sections, head/arm boards | worn foot pedal, straps across the drape | foot plate on floor, shadow |
| `surgicalLights` | landmark | ~40 | wall plate, 2 boom arms with joints, drop tubes, yokes, domes, lenses, handles | sterile handle covers in mint | wall plate on back wall |
| `vitalsMonitor` | machine | ~18 | 5-caster base, pole, bracket, bezel, screen, knob row | alarm LED, cable loop | casters on floor |
| `anesthesiaCart` | machine | ~35 | casters, cabinet, 5 drawers + handles, top tray, rail, side bin, small monitor, gas cylinders | syringe tray, label strips | casters on floor |
| `ivPole` | prop | ~14 | 5-leg base, pole, hooks, bag, drip chamber, line | half-empty bag | casters on floor |
| `mayoTray` | prop | ~16 | U base + casters, post, tray, rim, towel, instruments | gap in the instrument row while borrowed | casters on floor |
| `stool` | prop | ~12 | 5 casters, base star, gas column, foot ring, seat | turned slightly | casters on floor |
| `roomScanner` | machine | ~8 | wall bracket, puck housing, lens ring, cyan lens | status LED | wall bracket |

## Whole-object completeness matrix

| Hero / assembly | Coverage | Status | Mesh/group | Proof |
| --- | --- | --- | --- | --- |
| orTable base/column/top/pads | silhouette + support | required, built | `orTable` | hero crop |
| lights boom/arms/heads | silhouette + attachment chain to wall | required, built | `surgicalLights` | hero crop |
| monitors ×3 bezel/screen/mount | silhouette + mount | required, built | `vitalsMonitor`, `wallMonitor`, `cartMonitor` | hero crop |
| IV pole base/pole/bag/line | silhouette + connection to patient drape | required, built | `ivPole` | hero crop |
| cart cabinet/drawers/casters | silhouette + support | required, built | `anesthesiaCart` | hero crop |
| Mayo tray base/post/tray | silhouette + support | required, built | `mayoTray` | hero crop |
| stool base/column/seat | silhouette + support | required, built | `stool` | hero crop |
| cast caps/masks/gloves/scrubs | silhouette | required, built | `cast.*` | portraits |

Back faces of the walls and the slab underside are hidden in the cut-out overhang at 33°; orbit exposes them as plain plaster, which is acceptable for this GIF deliverable.

## Contact / Choreography Sheet

| Beat | Hands on | Anchor | Start | Contact | Release | Proof |
| --- | --- | --- | --- | --- | --- | --- |
| pick | nurse R palm | instrument on tray (1.74, 1.045, −0.45) | 0.75 | 1.15 | — | `handoff` strip |
| pass | nurse R → surgeon B R | handoff point (1.06, 1.17, −0.27) | 1.15 | 2.20 | 2.45 (nurse lets go) | `handoff` strip |
| return | surgeon B R → nurse R | handoff point | 7.10 | 7.70 | 7.95 (B lets go) | `return` strip |
| set down | nurse R palm | tray slot | 7.95 | 9.05 | 9.05 | `return` strip |

Ownership blends over 0.25 s at each handoff; palms stay within 0.08 m of the instrument while they own it (`qa/contact.mjs`).

## Ambient Loops

| Loop | Period (k) | Motion | Phase offset | Touches |
| --- | --- | --- | --- | --- |
| staff breathing | 3.33 s (k 3) | torso pitch, shoulder lift | per actor hash | cast |
| weight shift | 5 s / 10 s (k 2 / k 1) | pelvis roll, root sway 1.5 cm | per actor | cast |
| patient ventilation | 2 s (k 5) | drape chest rise | 0 | drape |
| lamp glow | 5 s (k 2) | halo + light intensity | lamps offset 1.3 rad | lights |
| ECG | 0.833 s (12 per loop) | scrolling trace + heart glyph | monitors share the beat | screens |

## Surface / Motion / FX Audit

- Slab edges: flat deck, no terrain; open sides end at the slab edge.
- Movers: none leave the slab.
- Event FX windows: scanner lens 3.35–5.75 s; scan bar 3.6–5.6 s; restore bar 7.0–8.6 s; tags only inside the twin band.
- Idle effects deliberately allowed: lamp halos (fixture-anchored), monitor screens.
- Translucent planes: lamp halos use `haloPlane` (radial-alpha), the scan glow uses a gradient texture, not flat quads.
- Whole-object fades: **none**. The twin transition is a hard clip-plane swap of material, not an opacity fade.

## Detail Budget

| Element | Count | Parts each | Story detail |
| --- | --- | --- | --- |
| Machines / stations | 4 (table, lights, cart, monitors) | 18–40 | straps, sterile covers, labels |
| People | 5 | ~90 (rig) + cap/mask/gloves | loupes, cap colours |
| Props | 3 (IV, tray, stool) | 12–16 | half bag, borrowed instrument gap |
| Ambient loops | 5 | — | — |

## Palette

- Length: **64** (`src/core/palette.js`, shader `vec3[64]`).
- Base: 12 paper/plaster/floor greys, 4 deep neutrals (no pure black).
- Accents: 10-step mint/teal scrub ramp, 4 drape teals, 6 skin, 4 hair, 5 metals, 3 warm lamp whites, 4 red/orange screen pops, 2 screen darks, 8 twin cyans/navies, 1 pleth green, 1 yellow tag dot.

## QA Frames

| Frame | Time | What it proves |
| --- | --- | --- |
| Hero idle | 0.6 | staging + palette |
| Handoff | 2.25 | palms on instrument at contact |
| Scan | 4.6 | scan line, solid ↔ twin boundary |
| Twin | 6.3 | full twin, tags readable |
| Restore | 7.8 | restore line, tags leaving |
| Return | 8.8 | instrument back to tray |
| Seam | 9.9 vs 0.0 | loop closes (pixel diff) |

## Risks

- Data-tag text legibility at 1600 × 900 after the palette snap.
- Thin cyan edges against the twin navy may speckle; points widened to 2 px.
- Surgeon heads vs lamp heads clearance (lamp bottoms ≥ 1.95 m, cap tops ≤ 1.82 m).
- GIF size: ordered dither hurts LZW; fall back to 15 fps / 1280 × 720 if > 10 MB.

## QA results (final build)

| Check | Command | Result |
| --- | --- | --- |
| console errors, 3 viewports | `qa/shoot.mjs` (1600×900, 1280×800, 390×844) | none |
| loop seam | `qa/loopcheck.mjs` freeze(0) vs freeze(10) | 0 px differ |
| determinism | same t reached from 5 different prior frames | 0 px differ |
| hand contact | owner palm ↔ instrument every 0.05 s | worst 0.032 m (≤ 0.08) |
| instrument teleport | max step per 1/60 s | 0.041 m at 7.4 s (fast reach, continuous) |
| per-entity motion | `qa/frames.mjs` 0.5–3.5 s | surgeonB ok; surgeonA/nurse flagged FROZEN by energy threshold (0.25/0.35 < 0.35) but sheets show the glance and the reach/pass; instrument EMPTY in isolated portrait (too small for the fitted frame) — read as harness limits, see `qa/frames/*/sheet.png` |
| not run | `qa/audit.mjs` (no movers/emitters in this scene), `sweep.mjs` (no walking actors), pose-bounds clearance sweep | UNVERIFIED |
