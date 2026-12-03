# Project decisions

The [kickoff summary](docs/meetings/2026-12-02-kickoff-summary.md) records the original demo scope and hosting plan.

## 2026-12-03

- Run the team demo with `SIM_MODE=mock` while Isaac integrates the live engine. Keep the five scenarios reproducible with seed 42 and support both values of `include_cv_telemetry`.
- Use a dedicated local PostgreSQL 17 database for the first import. The generated schema drops and recreates the clinic tables, so the import used an empty database. Deployment to the planned shared Supabase host remains open.
- Give the team private HTTPS access to the orchestrator through Tailscale Serve on port 8443. Distribute the hostname and individual machine-share invitations privately.
- Connect Claude Desktop to the MCP server over stdio. Both MCP tools call the same orchestrator as the web client. Each workstation can point `ORCHESTRATOR_URL` at its local API or the team's shared endpoint. [Claude Desktop setup](mcp_server/README.md)
- Cap live-mode simulations at 100,000 iterations in the orchestrator (`LIVE_MAX_ITERATIONS`). 1M live runs take 18 to 56 s for the 90-day scenarios and about 2.5 min for the 18-month supply scenario, past the MCP client's 60 s timeout. The contract still accepts up to 1M and mock mode is unchanged. The UI keeps its 1M option, and the audit receipt shows the iteration count that actually ran.
