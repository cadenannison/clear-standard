# AGENTS.md: Clinic Digital Twin

## 1. Mission
Demo-first Operating Room (OR) digital twin. Optimize for a reliable live pitch, not production.
- Never break `SIM_MODE=mock`. It must always pass end to end.
- Preserve the `include_cv_telemetry: true | false` toggle across all scenarios.

## 2. Lane ownership (do not cross boundaries)
| Path | Scope |
|---|---|
| `data_pipeline/` | Data ingestion, synthetic CV generation, Supabase DDL, `calibration_summary.json` |
| `engine/` | Isaac's DES/Monte Carlo engine (`engine/live_engine.py`), engine-side calibration loaders |
| `orchestrator/` | FastAPI gateway, Experiment Designer, Interpreter (`EvidencePacket` builder) |
| `mcp_server/` | Thin FastMCP server wrapping `ORCHESTRATOR_URL` |
| `web/` | James's Next.js/React chat UI, simulation ticker, CV toggle, Evidence Packet visuals |
| `contracts/` | **Shared and frozen** (see below) |

`contracts/`: never rename or remove a field in `contracts/schemas.py` without mirroring it in
`contracts/types.ts` and notifying the team. Additive optional fields only.

## 3. Architectural invariants
- Four contracts govern cross-lane communication: `TwinBaseline`, `ExperimentSpec`,
  `SimulationResult`, `EvidencePacket`.
- Single gateway: `web/` and `mcp_server/` only call `orchestrator/` (`POST /api/simulate`).
  They never import `engine/`.
- Deterministic seeds (`seed=42`) so demo numbers stay reproducible.
- `orchestrator/interpreter.py` keeps a deterministic fallback that works with no LLM API key.

## 4. Verification and git hygiene
- Run `make check` before pushing or marking a task done.
- Branch naming: `feat/<lane>-<topic>`. Conventional commit prefixes (`feat(data): ...`,
  `feat(engine): ...`).
- **Never** add AI `Co-Authored-By` trailers to git commits.
- Never commit `.env`, API keys, SSH keys, or raw Kaggle files.
- This repository is public. Check what you are publishing, including engine code.

## 5. Commands
`make setup` · `make dev-api` · `make dev-mcp` · `make data-all` · `make check` · `make format`

## 6. Background
- Kickoff decisions: `docs/meetings/2026-12-02-kickoff-summary.md`
- Architecture diagram: `docs/architecture/system-overview.png`
- General engineering patterns: `projectGuidelines.md`. Apply its code style where it fits Python;
  the folder layout and lanes in this file take precedence.
