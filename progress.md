# Project progress

## 2026-12-04: /twin wired to /api/ask

Uncommitted in `~/dev/clear-standard` (`main`). Ported from `feat/web-ask-chat` (601574f).

- `web/src/lib/api.ts`: added `ask()` (`POST /api/ask`, 90 s timeout).
- `web/src/app/twin/page.tsx`: free text, including `?ask=` from `/live/`, goes through
  `/api/ask`, with the local keyword router and `/api/simulate` as fallback. Added the match
  step, preset suggestion chips and the preset-aware camera re-run. Runs still show the twin
  animation for at least 5.4 s; a "no match" answer shows its note as soon as it arrives.
- `web/README.md`: updated the Question row and ticker text for `/twin/`.
- Checks: `npm ci`, `npm run check`, `npm run build` and `make check` (110 tests) passed.
  No browser or hand test yet.

## 2026-12-04: pre-demo fixes

Uncommitted in `~/dev/clear-standard` (`main`).

- `pyproject.toml`: FastAPI pinned to `>=0.115,<0.130`; `make setup` installed 0.129.2.
- `web/src/app/page.tsx`: new empty-state heading; the ticker now has 3 steps.
- `orchestrator/interpreter.py` and 10 files in `web/src/fixtures/`: the badge starts `Data: …`
  instead of a confidence level. The field name is unchanged.
- `tests/test_interpreter_live.py`: updated the 10 mock packet hashes, after confirming that
  restoring the old badge text reproduces all 10 previous hashes.
- Mock packets now differ from `main` only in the `confidence_badge` text; this supersedes the
  2026-12-03 note that they are byte-identical.
- Merged Reed's #8: dropped the `fastapi<0.130` pin for #8's pins (`fastapi>=0.165.1`,
  `opentelemetry-api<1.46`, `requirements.lock`).
- Checks: `make check` passed (103 tests with #8 merged). In `web/`, `npm run check` and `npm run build` passed
  after `npm ci`. The API health check and the web UI still need a hand test.

## 2026-12-03: live demo first pass

Verified on a development Mac with the narrative, web and docs branches merged locally. Not yet
pushed, merged or run on the demo host.

| Area | Verified |
| --- | --- |
| Narratives | Live headlines, summaries and recommendations for all five scenarios, cameras on and off. Mock packets are byte-identical to `main`. |
| API | All 10 live combinations returned identical packets on repeat (apart from `runtime_ms`) at 10,000 runs and at the 100,000 cap. Slowest request: 24 s (cameras-on supply savings at the cap). |
| MCP | `run_clinic_simulation` over stdio returned live OR-3 packets with cameras on and off. |
| Web UI | Headless Chrome: all five questions with cameras on and off, free-text routing, the live iteration cap, and the labelled fallback to recordings with the API stopped. |
| Repository checks | `make engine-test`, `make check` (all tests, none skipped), `npm run check` and `npm run build` passed. |

### Open work

- **Demo host.** Run `make engine`, set `SIM_MODE=live`, and keep the API running after a reboot.
- **Engine (Isaac).** The cameras-off OR-3 supply finding says raising the par level "moves the modelled delay only to 11.5 min", but that arm does not model the effect. OR-3 baseline on-time starts and overtime differ by camera setting for the same past. Instrument wait may be counted twice in case duration. Several scenario `overrides` are ignored by the live engine.
- **Router.** Free text is matched strictly; use the suggestion chips if a phrasing gets no match.

## 2026-12-03

| Area | Verified on the demo host |
| --- | --- |
| Data | `make data-all` generated seven CSVs and passed the integrity and planted-signal checks. The PostgreSQL import matched all seven CSV row counts, totaling 29,042 rows plus four seeded operating rooms. |
| API | The private HTTPS health check reported mock mode and a loaded calibration summary. All five scenarios returned valid Evidence Packets with camera telemetry both on and off. The reported simulation outcomes are scripted mock results. |
| Claude Desktop | The configured `clinic-digital-twin` server listed scenarios and ran the OR-3 experiment over MCP with both telemetry settings. [Setup guide](mcp_server/README.md) |
| Repository checks | `make check` passed lint, formatting, and all 29 tests. |
| Live engine (branch `feat/engine-rust-des`, Isaac's laptop, not yet on the demo host) | All five scenarios ran with camera telemetry on and off at 10,000 iterations in 0.2 to 1.2 s. The baseline arm reproduced the calibration (561 cases, 37.8% SKU-007 stockouts, 24.1 min turnover, instrument waits on 33% of cases). `make check` passed all 40 tests, 11 of them new live-engine tests that are skipped when the binary is not built. |

### Open work

- **Team access.** Confirm a teammate can open `/api/health` from their own Tailscale-connected laptop. The API currently runs as a transient user service and needs restarting after a host reboot.
- **Web UI.** Jay has the API contract and endpoint for building the chat interface, telemetry toggle, and result views. [Frontend handoff](web/README.md)
- **Live simulation.** The engine is built on `feat/engine-rust-des` and not merged. Remaining: review and merge, then `make engine` on the demo host before switching it to `SIM_MODE=live`. The interpreter narrates live results with its generic template, so live headlines are plainer than the scripted mock ones. Large runs: 100,000 iterations take 2 to 15 s; 1,000,000 take 31 to 56 s for the 90-day scenarios and about 150 s for the 540-day one, against the MCP server's 60 s timeout. [Engine notes](engine/README.md)
- **Database hosting.** The local import is verified. Deployment to the shared Supabase host is pending. [Project decisions](decisions.md)
- **iPhone client.** Built on `feat/ios-client` (not yet merged). Verified in the iPhone 17 simulator against the live API: the Twin tab runs the OR-3 question with the loading loop and shows its Evidence Packet, and the Reports, Alerts and Settings tabs render. Typed questions route as on the web: the bundled router passed the web router's 54 cases in JavaScriptCore. Not yet verified: opening a report, the thumbs, copy and share buttons, notification delivery (needs a tap on the permission prompt), a real phone, and remote push. [iOS notes](ios/README.md)
