# Project progress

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
