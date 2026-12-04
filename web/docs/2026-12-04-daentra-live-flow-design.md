# Demo flow: sign-in → Daentra Live → the twin (approved 2026-12-04)

## Why
Set the scene for people watching the pitch: an OR operator uses Daentra's existing camera
product (live insights on a floorplan), spots a problem, and opens the new capability, the
digital twin, to test a change. Daentra Live is context, not the product being sold.

## Flow
1. `/` Sign-in: Daentra sign-in for a fictional hospital (Northgate General · Perioperative),
   pre-filled, one click. No real auth.
2. `/live/` Daentra Live: a realistic surgical-floor plan, redrawn by us in the layout of
   Getinge's published sample "OR department with 4 operating rooms" (H formation: OR-3/OR-4
   top, OR-1/OR-2 bottom, shared induction rooms, sterile corridor left, recovery/PACU beds in
   the middle, supply/dirty utility/changing rooms top, entrance right) plus pre-op holding.
   Overlays from the cameras, ticking: OR state (in case / turnover / idle), case phase, staff
   count, minutes behind, PACU and pre-op bed occupancy, camera icons, KPIs, an event feed.
   OR-3 is flagged: afternoon Ortho running ~14 min behind, staff leaving mid-case (foreshadows
   the twin's answer: a missing arthroscopy tray).
3. Hand-off (option C): clicking OR-3 (or its alert) opens `/twin/?q=or3_bottleneck`, which runs
   "Why is OR-3 running late?" automatically. A "Test a change in the twin" button opens `/twin/`
   empty for any question.
4. `/twin/` the existing chat demo, badged as Daentra's new twin capability, with a link back to Live.

## Non-goals
Real auth; real hospital data; making Live look like the product being sold.

## Approaches
1. Inside `web/` as new routes (picked): one app, one deploy, scripted hand-off by URL.
2. Static pages on the marketing site: split codebase, clumsier hand-off.
3. Floor as a 3D pixel diorama: much more work, reads less like a real plan.

## Left to the builder
Exact coordinates, colours, tick cadence, KPI values, feed wording (illustrative, consistent
with the OR-3 fixture).
