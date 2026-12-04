# web/: chat UI (Jay)

Reed owns the API this UI calls (`orchestrator/`), plus `mcp_server/` and infra/DB (`schema.sql`).
The UI calls only the orchestrator. It never imports the engine.

## Run it

```bash
make setup && make dev-api      # repo root, Python 3.11+ (API on :8000, SIM_MODE=mock)
cd web && npm install && npm run dev   # http://localhost:3000
```

Point at another orchestrator with `web/.env.local` (see `.env.example`):

```bash
NEXT_PUBLIC_API_BASE=https://<team-host>:8443   # shared endpoint, ask Reed; needs Tailscale on your laptop
NEXT_PUBLIC_USE_FIXTURES=1   # optional: never call the API, use recorded packets
```

If the API is unreachable, the UI falls back to recorded Evidence Packets in
`src/fixtures/` (all 5 scenarios, cameras on and off), so a demo never shows a blank
screen. Each such result is labelled as a recording, with the engine that produced it
(mock or live) and the reason for the fallback. The simulate call waits up to 60 s;
health and scenario lookups give up after 5 s.

## Contract

`src/contracts/types.ts` is a verbatim copy of `contracts/types.ts`. `npm run dev`
and `npm run build` re-copy it; `npm run check` fails if the copy drifts. Do not hand-edit it.

## Inputs (from the 2026-12-02 kickoff)

| Input | Contract field | UI |
| --- | --- | --- |
| Question | `AskRequest.question` | Chat at `/twin/`: free text goes to `POST /api/ask`: the orchestrator's Claude router picks one of ~55 hard-coded presets (5 in mock mode) or answers "no match" with suggestion chips. If the API is offline or has no `ANTHROPIC_API_KEY`, `src/lib/router.ts` routes locally to the 5 base scenarios as before. The bottom chips still run the 5 base scenarios |
| OR Camera Sensors ON/OFF | `include_cv_telemetry` | Sidebar toggle; "Re-run with cameras OFF/ON" compares the same question |
| Simulation runs (each replays the whole period) | `iterations` (100..1,000,000) | 1K / 10K / 100K / 1M; the live engine runs at most 100K |

Output: one `EvidencePacket` per question, rendered by `src/components/Evidence.tsx`
(delta cards, p10/p50/p90 chart, bottlenecks by source system, audit receipt), after the
3-step ticker `Loading calibrated clinic baseline` -> `Running N simulations` -> `Verifying evidence receipt`.

On `/twin/`, free text (typed there or handed over from `/live/` with `?ask=`) first shows
`Matching your question to an experiment` until `/api/ask` returns (it returns with the
simulation already run), then plays the other steps. `AskResponse.message` (how the preset
differs from what was asked) appears above the packet, and `AskResponse.suggestions` appear
as chips below it or under a "no match" note.

## Checks and build

```bash
npm run check   # contract drift + router cases + TypeScript + ESLint
npm run build   # static export to web/out/ (NEXT_PUBLIC_BASE_PATH for a sub-path host)
```

Fixtures were recorded from the live engine API (10,000 runs, seed 42) on 2026-12-03.
Re-record after live numbers or narratives change:
`for s in ...; curl -X POST $API/api/simulate ... > src/fixtures/<scenario>-<true|false>.json`.
