# Project decisions

The [kickoff summary](docs/meetings/2026-12-02-kickoff-summary.md) records the original demo scope and hosting plan.

## 2026-12-04: wider preset catalog

- The live catalog grows from 55 to 131 presets. Each still runs only overrides the engine reads, and Claude still only picks from the list.
- One new scenario id, `operations`, instead of one per lever: it keeps the contract change to a single additive value (mirrored in `contracts/types.ts` and the web copy). Each `operations` experiment changes exactly one thing the simulator already models: same-day cancellations (`cancel_rate_scale`), booked cases per day (`daily_cases_delta`), turnover (`turnover_delta_min`), start lateness (`start_delay_scale`), a closed room (`close_room`), staff call-outs (`callout_scale`) or sterile processing techs (`sterile_tech_delta`). Its net margin is revenue change minus OR overtime, RN payroll and backfill, and any added techs' wages. It is live only; `POST /api/simulate` answers 404 for it because it has no base question.
- The existing scenarios take new overrides: nurse cuts and headcount changes (`rn_circulator_count_delta`; `compare_sterile_tech_plus_1` is now honoured), Sarah Chen variants (`key_employee_change`: `replace`, `half_shifts`, `all_shifts`), an OR-3 par level cut to 1, and more horizons.
- `operations` experiments that change cancellations, volume or rooms do change case counts, unlike the 2026-12-03 scenarios.
- Still not covered, because the data or model lacks it: named nurses other than Sarah Chen (no per-person data), supply problems in rooms other than OR-3, adding a room, longer hours, block scheduling and case mix. The router answers "no match" for these.
- Reed approved editing `engine/` for this; Isaac reviews those changes before merge.

## 2026-12-04: free-text chat

- Free-text questions go to `POST /api/ask`. Claude (`claude-opus-5-5` at first, now `claude-haiku-5-5`; low effort) picks one of about 55 hard-coded presets through a JSON schema whose experiment ids are an enum, or answers "no match" with up to three suggestions. It never invents an experiment or a number; the kickoff's "hard-coded questions" decision stands, with more of them.
- The presets are the five base scenarios plus 50 variants built only from overrides the live engine reads: nurse uplift (5 to 30%), OR-3 tray par level (3 to 6), camera waste target (2 to 10%) and horizon (1 to 18 months). Mock fixtures ignore those overrides, so mock mode offers only the five base presets.
- The 2026-12-03 rule still holds: no answer is better than a wrong one. Claude reports the period and size the question names, and code (`designer.assess`), not the model, decides how close a preset must be to run. A period that differs by more than 10% is never run, because totals scale with the period. A size runs only within half a catalog step (2.5 points of nurse uplift, 1 point of waste target), and a par level must match exactly. Anything further is offered as the first suggestion and runs only on a click. When a small size gap does run, the answer says so above the packet.
- Questions that mention cameras do not change the camera switch, so the cameras on/off comparison stays the same question. When the question and the switch disagree, the answer says which setting ran.
- Without `ANTHROPIC_API_KEY` the router reports itself unavailable and the web UI falls back to its local keyword router; nothing else needs the key. `make ask-eval` checks the final run-or-offer outcome for 30 labelled questions with the real API; it has not been run yet (no key).
- Python dependencies are pinned in `requirements.lock` (`make setup` installs it, `make lock` regenerates it). `opentelemetry-api` stays below 1.46 because FastAPI 0.165.1 telemetry fails on it.

## 2026-12-03: live demo first pass

- Live narratives take every number and direction from the `SimulationResult`. A net gain under $5,000, or one whose p10 to p90 range spans zero, gets no recommendation to act.
- The free-text router prefers no answer to a wrong one: a question must use only words its experiment accounts for. (This is the web UI's keyword router, still the fallback; the 2026-12-04 Claude router applies the same principle through `designer.assess`.)
- Offline fixtures are recorded from the live engine (10,000 runs, seed 42) and labelled as recordings.
- Caden owns `data_pipeline/`.

## 2026-12-03

- Run the team demo with `SIM_MODE=mock` while Isaac integrates the live engine. Keep the five scenarios reproducible with seed 42 and support both values of `include_cv_telemetry`.
- Use a dedicated local PostgreSQL 17 database for the first import. The generated schema drops and recreates the clinic tables, so the import used an empty database. Deployment to the planned shared Supabase host remains open.
- Give the team private HTTPS access to the orchestrator through Tailscale Serve on port 8443. Distribute the hostname and individual machine-share invitations privately.
- Connect Claude Desktop to the MCP server over stdio. Both MCP tools call the same orchestrator as the web client. Each workstation can point `ORCHESTRATOR_URL` at its local API or the team's shared endpoint. [Claude Desktop setup](mcp_server/README.md)
- Build the live engine as a standalone compiled binary (`engine/sim`, Rust) that the Python engine calls as a subprocess with JSON in and out. Mock mode and `make setup` need no Rust toolchain; only the host running `SIM_MODE=live` runs `make engine`. The engine is written for this repository. [Engine notes](engine/README.md)
- Hardcode the translators from the calibrated baseline and the five scenarios to engine inputs (`engine/translators.py`), as agreed at kickoff. The file says so in its header; the UI does not.
- With camera telemetry off, the live engine leaves out every mechanism only cameras can observe and replays what the EHR recorded instead. It emits no `CV_SENSOR` finding and no camera-only metric.
- The live model treats case volume as booked, not capacity-driven, because the generated schedule leaves rooms idle after early afternoon. Scenario money effects come from payroll, backfill overtime, and non-operating room minutes priced at the calibration's assumed OR-minute cost. Live results therefore differ from the hand-set mock fixtures: case counts do not change in any scenario.
- Cap live-mode simulations at 100,000 iterations in the orchestrator (`LIVE_MAX_ITERATIONS`). 1M live runs take 18 to 56 s for the 90-day scenarios and about 2.5 min for the 18-month supply scenario, past the MCP client's 60 s timeout. The contract still accepts up to 1M and mock mode is unchanged. The UI keeps its 1M option, and the audit receipt shows the iteration count that actually ran.
- Add an iPhone client (`ios/`): a native SwiftUI app with four tabs (Twin, Reports, Alerts, Settings) that calls the orchestrator API directly and renders Evidence Packets natively. The twin animations are the rendered loops from `web/twin-animation`, copied into the app. The report list and the alert feed are sample content and say so on screen; every figure shown comes from an API result. Typed questions run through the web UI's own router, generated into the app from `web/src/lib/router.ts` and run in JavaScriptCore, so both clients accept and refuse the same questions. The thumbs under an answer are stored on the device only. Alerts are local notifications raised from a real result, plus a sample push file for the simulator. Remote push to real phones is out of scope until someone provides an Apple Developer push key and a sender. [iOS notes](ios/README.md)
