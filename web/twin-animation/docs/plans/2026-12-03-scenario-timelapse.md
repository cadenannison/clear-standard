# Scenario Timelapse Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A 12 s seamless loop of the hero operating room, held in its twin look, where an AI flashes through 8 scenarios (each visibly changing the room) with a racing 10,000-scenario counter and a BEST end beat.

**Architecture:** Second esbuild entry `src/lab.js` reusing the hero's room, props, cast, twin and stage. Scenario timing is a pure data module (`src/lab/timeline.js`, node-testable). Scenario props are built before `createTwin` so they get twin copies, then toggled per scenario. Agent flows + floor heat are plain three.js meshes outside the twin roots. HUD is a 2D canvas over the WebGL canvas; export screenshots the wrapper.

**Tech Stack:** three 0.170, esbuild, playwright-core (QA/export), node:test, ffmpeg.

**Spec:** `docs/2026-12-03-scenario-timelapse-design.md`

## Global Constraints
- Hero entry (`src/main.js`, `dist/app.js`) renders pixel-identically to before: shared-module changes are additive with defaults.
- Loop `LAB_LOOP = 12` s; every motion a pure function of t; freeze(0) ≡ freeze(12) pixel-for-pixel (WebGL and HUD).
- No days, clocks-as-progress or "time passing" copy. Counter reads scenarios, end card reads "10,000 scenarios · 1.6 s".
- Palette: only entries of `C` (core/palette.js) for materials and HUD colours.
- All figures illustrative.

## Review Focus
- Loop seam with props mid-pop at t≈0/12 → baseline room with no extras at both ends (lab check seam = 0).
- "Sarah leaves" hides nurse AND instrument → no floating instrument (frame shot review at that scenario).
- HUD on a resized/non-16:9 page (site embed) → text stays inside canvas, scaled by height (shot at 1200×900).
- Hidden page / no WebGL on the site → MP4 fallback shows, hidden attribute respected.
- Stage at 5× speed → speed × LAB_LOOP must be a multiple of the hero LOOP (5 × 12 = 60 = 6 × 10) so staff motion is seamless.

---

### Task 1: Timeline module (pure)
**Files:** Create `src/lab/timeline.js`, Test `test/timeline.test.mjs`
**Produces:** `LAB_LOOP = 12`, `SPEED = 5`, `SCENARIOS` (8 entries `{id, label, result, good, extras:string[], hide:string[], routes, heat}`), `BEST` (index), `labState(t) → {phase:'intro'|'run'|'best'|'outro', index:number|-1, u:number, counter:number, scenarioNo:number}`.
Timing: intro 0–0.6, 8 × 1.2 s runs 0.6–10.2, best 10.2–11.4, outro 11.4–12.
- [ ] Tests: `labState(0)` and `labState(12)` deep-equal; phase 'run' index 0 at t=0.7, index 7 at t=10.1; counter monotonic non-decreasing over 0–11.4, equals 10000 during 'best', 0 at intro; every SCENARIOS entry has non-empty label/result; `SPEED*LAB_LOOP % 10 === 0`.
- [ ] Run `node --test test/` → FAIL, implement, → PASS.

### Task 2: Scenario props + twin override
**Files:** Create `src/lab/extras.js`; Modify `src/scene/twin.js` (`update(t, lens, fronts?)`), `src/scene/props.js` (export `buildCart`), `src/scene/cast.js` (export `staff`).
**Produces:** `buildExtras(mats) → {group, items: Record<id, {group, pop(k:number)}>, screens}` with ids `nurse2`, `tech`, `carm`, `supplyCart`, `cart2`, `vending`.
- [ ] Hero unchanged: `npm run build` then hero loopcheck still seam 0.

### Task 3: Flows, heat, HUD, lab entry, page
**Files:** Create `src/lab/flows.js` (`createFlows(scene) → {update(t, state)}`), `src/lab/hud.js` (`drawHud(ctx, w, h, state, t)`), `src/lab.js`; Modify `build.mjs` (second entry → `dist/lab.js`, `lab.html`).
`window.__diorama` on the lab page exposes `LOOP=12`, `freeze`, `seek`, `play`, `view`, `state()`.
- [ ] `qa/labcheck.mjs`: seam diff (WebGL + HUD) = 0, determinism at 5 probes = 0, no console errors.
- [ ] Shots at each scenario midpoint reviewed by eye.

### Task 4: Export + site page
**Files:** Modify `export/render.mjs` (`SEL` env for the screenshot target); site `scenarios.html`, `assets/lab.js`, `assets/scenarios-lab.mp4`, nav links, `#anything` CTA.
- [ ] MP4 + GIF in `export/`, GIF < 10 MB.
- [ ] Site page verified in browser (live canvas, hero still fine), pushed.
