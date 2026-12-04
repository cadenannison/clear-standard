# Project decisions

The [kickoff summary](docs/meetings/2026-12-02-kickoff-summary.md) records the original demo scope and hosting plan.

## 2026-12-04: free-text chat

- Free-text questions go to `POST /api/ask`. Claude (`claude-opus-5-5`, low effort, server-side refusal fallback) picks one of about 55 hard-coded presets through a JSON schema whose experiment ids are an enum, or answers "no match" with up to three suggestions. It never invents an experiment or a number; the kickoff's "hard-coded questions" decision stands, with more of them.
- The presets are the five base scenarios plus 50 variants built only from overrides the live engine reads: nurse uplift (5 to 30%), OR-3 tray par level (3 to 6), camera waste target (2 to 10%) and horizon (1 to 18 months). Mock fixtures ignore those overrides, so mock mode offers only the five base presets.
- When the question names a size or span the catalog lacks, the router picks the closest preset and the answer says what differs. A wrong experiment is treated as worse than no answer.
- Without `ANTHROPIC_API_KEY` the router reports itself unavailable and the web UI falls back to its local keyword router; nothing else needs the key. `make ask-eval` checks routing against 28 labelled questions with the real API.
- Python dependencies are pinned in `requirements.lock` (`make setup` installs it, `make lock` regenerates it). `opentelemetry-api` stays below 1.46 because FastAPI 0.165.1 telemetry fails on it.

## 2026-12-03: live demo first pass

- Live narratives take every number and direction from the `SimulationResult`. A net gain under $5,000, or one whose p10 to p90 range spans zero, gets no recommendation to act.
- The free-text router prefers no answer to a wrong one: a question must use only words its experiment accounts for.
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
