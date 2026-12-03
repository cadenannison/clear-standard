# Project progress

## 2026-12-03

| Area | Verified on the demo host |
| --- | --- |
| Data | `make data-all` generated seven CSVs and passed the integrity and planted-signal checks. The PostgreSQL import matched all seven CSV row counts, totaling 29,042 rows plus four seeded operating rooms. |
| API | The private HTTPS health check reported mock mode and a loaded calibration summary. All five scenarios returned valid Evidence Packets with camera telemetry both on and off. The reported simulation outcomes are scripted mock results. |
| Claude Desktop | The configured `clinic-digital-twin` server listed scenarios and ran the OR-3 experiment over MCP with both telemetry settings. [Setup guide](mcp_server/README.md) |
| Repository checks | `make check` passed lint, formatting, and all 29 tests. |

### Open work

- **Team access.** Confirm a teammate can open `/api/health` from their own Tailscale-connected laptop. The API currently runs as a transient user service and needs restarting after a host reboot.
- **Web UI.** Jay has the API contract and endpoint for building the chat interface, telemetry toggle, and result views. [Frontend handoff](web/README.md)
- **Live simulation.** Isaac's discrete-event and Monte Carlo integration is pending. [Engine entry point](engine/live_engine.py)
- **Database hosting.** The local import is verified. Deployment to the shared Supabase host is pending. [Project decisions](decisions.md)
