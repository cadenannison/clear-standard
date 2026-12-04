# Use the clinic digital twin in Claude Desktop

Claude Desktop starts the MCP server over stdio. The server calls the FastAPI
orchestrator at `ORCHESTRATOR_URL`.

1. From the repository root, run `make setup`. For a local demo, run
   `SIM_MODE=mock make dev-api` and leave it running. Check
   `http://127.0.0.1:8000/api/health` for `"status":"ok"` and `"sim_mode":"mock"`.
   If you're using the team's shared API, connect to Tailscale and use its HTTPS
   base URL for the health check and the configuration below.
2. Open Claude Desktop's developer settings and edit its configuration. Merge
   the `clinic-digital-twin` entry into `mcpServers`. Replace both example paths
   with absolute paths to your checkout.

   ```json
   {
     "mcpServers": {
       "clinic-digital-twin": {
         "command": "/absolute/path/to/clear-standard/.venv/bin/python",
         "args": ["/absolute/path/to/clear-standard/mcp_server/server.py"],
         "env": {
           "ORCHESTRATOR_URL": "http://127.0.0.1:8000"
         }
       }
     }
   }
   ```

3. Quit and reopen Claude Desktop. Ask it to use `list_clinic_scenarios` to
   list the five scenarios. Then ask it to run `or3_bottleneck` twice with
   `run_clinic_simulation`, once with `include_cv_telemetry` on and once off.
   Each Evidence Packet's `audit_receipt.include_cv_telemetry` should match
   the setting requested for that run.
4. Free text: ask Claude to use `ask_clinic_twin` with a question such as "what if we
   hire 20% more nurses for six months?". The orchestrator maps it to one preset
   experiment (`list_clinic_experiments` lists them: 131 in live mode, 5 in mock) and
   returns the packet, or
   `matched: false` with suggestions. Routing needs `ANTHROPIC_API_KEY` on the API host.
