# Sources

Research log for Twin Theatre. Sourcing mode is **authored-only** (the brief
requires all characters and props to be original), so no model libraries were
searched or downloaded. Subject research used general domain knowledge of
operating-room layout; no footage or images were fetched, and no reference
contact sheets exist in `refs/`. That gap is recorded honestly rather than
padded.

## Shape

| Question | Searched | Found | Decision |
| --- | --- | --- | --- |
| what an OR contains and where | none run (domain knowledge) | table centred under twin ceiling/boom lights; anaesthesia station at the head end behind an ether screen; scrub nurse with a Mayo stand at the foot; IV pole and vitals monitor near the head; floor-marked sterile zone | built to that layout, stylised toy-scale |
| what a surgical light looks like | none run | dome head, LED cell ring, centre sterile handle, articulated spring arms from a mount | `props.js` `lampHead`, wall-boom mount (no ceiling in a cutaway) |
| what a vitals monitor shows | none run | ECG, pleth, HR/SpO₂/NIBP numbers | `screens.js` layouts; generic values, no device UI copied |

## Motion

| Question | Searched | Found | Decision |
| --- | --- | --- | --- |
| instrument handoff grammar | none run (standard scrub-nurse practice) | nurse presents the instrument handle-first into the surgeon's open hand; surgeon closes, nurse lets go | 0.25 s ownership blend; nurse releases after B grips (`TL.ownBtoB`) |
| ECG timing | none run | 72 bpm → 0.833 s period | 12 beats per 10 s loop so the trace wraps seamlessly |
| ventilated breathing | none run | ~12–20 breaths/min | 2 s period (k = 5) on drape and cart CO₂ bar |

## Assets

| Asset | Ladder step | Source / query | Licence | Decision |
| --- | --- | --- | --- | --- |
| every prop and the room | 4 (hand-built) | not searched: brief requires original geometry | own work | `src/scene/room.js`, `props.js` |
| cast rig | skill template | `~/skills/diorama/templates/peopleModel-street.js` | MIT (skill) | reused; added scrub cap, mask, loupes in `cast.js` |
| screen and tag text | runtime canvas | browser generic `monospace` | system font, not embedded | no font files shipped |

## Proof

| Beat | Capture | Compared against | Result |
| --- | --- | --- | --- |
| idle / handoff / scan / twin / restore / return / seam | `qa/shoot/export-*.png`, `qa/shots/*.png` | DESIGN.md beat sheet | read as intended |
| handoff contact | `qa/loopcheck.json` | palms ≤ 0.08 m | worst 0.032 m |
| loop seam | `qa/loopcheck.json` | freeze(0) vs freeze(10) | 0 differing pixels |
