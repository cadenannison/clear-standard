# Scenario timelapse — design (approved 2026-12-03)

## Why
Show visually what it means for an AI to test many scenarios in the clinic's digital
clone, near-instantly. For a new page on the Daentra site and for pitch slides.

## Goals
- Same operating room as the hero, held in the navy/cyan twin look throughout.
- 12 s seamless loop. ~8 scenarios flash by (~1 s each); each visibly changes the room:
  +1 nurse, Sarah leaves (a staff member fades out), a new machine (C-arm) wheels in,
  supply cart moved, tray repositioned, second anesthesia cart, lobby vending machine.
- Staff replay their actions at high speed with faint motion trails; a floor heatmap
  redraws per scenario.
- In-canvas HUD: "AI AGENT · TESTING SCENARIOS", "Scenario 0473 · +1 nurse", a result
  chip (green/red, e.g. "+8% on time"), a counter racing to 10,000.
- End beat: "10,000 scenarios · 1.6 s", the best scenario flashes back tagged BEST, loop.

## Non-goals
Interaction beyond orbit; backend calls; real data (all figures illustrative).

## Anti-goals
Days, clocks or anything that reads as time passing. Any change to the hero animation.

## Approaches
1. **New timelapse mode in the existing diorama engine (picked).** Reuses room, cast and
   twin look; yields the live page, MP4/GIF for slides, and the video fallback.
2. Video only: same scene work, page plays an MP4. Not adjustable without re-render.
3. DOM labels over the existing loop: nothing in the room changes. Dropped.

## Decided
- Build in `or-digital-twin` as a second entry (`src/lab.js` → `dist/lab.js`), sharing scene
  modules; hero entry untouched.
- Site: `scenarios.html` ("Test anything"), linked from nav and the "Infinite applications"
  section; live canvas with MP4 fallback.

## Left to the builder
Exact props, timing, colours, the three extra scenarios.
