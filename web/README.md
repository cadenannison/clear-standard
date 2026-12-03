# web/: chat UI (Jay)

Reed owns the API this UI calls (`orchestrator/`), plus `mcp_server/` and infra/DB (`schema.sql`).

## Setup
1. Copy `contracts/types.ts` directly into the frontend. Do not hand-edit the copy.
2. Start the API from the repo root: `make setup && make dev-api`.

## API
- `GET http://127.0.0.1:8000/api/scenarios` returns the 5 demo scenarios.
- `POST http://127.0.0.1:8000/api/simulate` returns an `EvidencePacket`.

```bash
curl -s -X POST http://127.0.0.1:8000/api/simulate \
  -H 'Content-Type: application/json' \
  -d '{"scenario_id":"or3_bottleneck","include_cv_telemetry":true,"iterations":10000}'
```

The UI calls only the orchestrator. It never imports the engine.

## Suggested hero moment
1. 4-step progress ticker: `Querying 5 clinic feeds` -> `Calibrating twin` ->
   `Simulating 10,000 shifts` -> `Verifying evidence receipt`.
2. A prominent **OR Camera Sensors (ON/OFF)** toggle bound to `include_cv_telemetry`.
3. Results: `delta_cards`, a `p10/p50/p90` chart (`chart_series`), `top_bottlenecks`,
   and the `audit_receipt`.
