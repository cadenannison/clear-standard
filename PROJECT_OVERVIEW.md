# Clinic Digital Twin: Project Overview

*Working draft, 2026-12-04. Sources: the kickoff summary, `decisions.md`, `progress.md`, `AGENTS.md` and the code on `feat/ios-client`.*

---

## 1. One-line pitch

**Test changes on a simulated copy of the clinic before you make them in the real one.**
A digital twin of a surgical clinic, focused on the operating room (OR), turns camera and back-office data into a Monte Carlo simulation. Staff or AI agents can ask it operational questions and get answers backed by thousands of simulated runs, not just LLM reasoning.

---

## 2. Problem

- Clinic operations decisions (staffing, scheduling, supplies, layout) are high-stakes, slow to reverse and usually made on intuition or spreadsheets.
- Data sits in separate systems: EHR, HR, staffing, supply chain and (more and more) OR cameras and sensors. The costly problems usually sit **between** those systems, where nobody looks. Example: a tray stockout in one room causes afternoon delays, which cause overtime.
- Putting raw data into an LLM gives plausible answers, but nothing an administrator can trust for a six-figure decision.
- Healthcare staff are tired of **"one more dashboard."**

## 3. Solution

A **simulation-backed decision engine** that:

1. **Ingests** clinic data sources: computer-vision (CV) OR telemetry, EHR cases, HR, staff shifts and inventory.
2. **Calibrates** a twin of the clinic (`TwinBaseline`): distributions, probabilities, resources and economics.
3. **Runs experiments**, using a discrete-event Monte Carlo engine with up to 100k live iterations and deterministic seeds.
4. **Explains results** in plain language as an **Evidence Packet**: headline, recommendation, delta cards, chart, top bottlenecks and an audit receipt.
5. **Meets users where they already work**: an MCP server for Claude Desktop and Claude Enterprise, a web chat UI and a native iPhone app.

### Differentiators

| | Plain LLM over data | Clinic Digital Twin |
|---|---|---|
| Basis of answer | Reasoning over inputs | Empirical results of 10k–100k simulated runs |
| Uncertainty | Implicit | p10 / p50 / p90 bands on every metric |
| Reproducibility | Non-deterministic | Seeded (`seed=42`), replays exactly |
| Cross-system effects | Only what's in context | Modelled mechanisms (tray → delay → overtime) |
| Hallucinated numbers | Possible | Router can only choose from hard-coded experiments; every number comes from the engine |
| Delivery | Another tool | Inside Claude (MCP), web and phone |

**The camera toggle (`include_cv_telemetry`).** Every scenario runs with cameras on and with cameras off. With cameras off, the twin falls back to what the EHR and back office record. The difference between the two runs shows what the sponsor's sensors add, measured in dollars.

---

## 4. Demo scenarios

The five base scenarios (hard-coded, `contracts/scenarios.json`). Headlines below are the recorded fixtures (cameras on, 10,000 runs, seed 42):

| # | Question | Headline result | Recommendation |
|---|---|---|---|
| 1 | Why do afternoon Orthopedic cases in OR-3 keep running late? | A missing arthroscopy tray drives OR-3 delay: fixing stock cuts it from **11.8 → 5.1 min** | Raise SKU-007 tray par level to 4 |
| 2 | We just let Sarah Chen go. What's the 90-day impact? | **–$145.4K** net quarterly; slower turnover outweighs payroll saved | Keep her float coverage; cross-train first |
| 3 | What if we increase OR nursing staff by 10%? | 10% more RNs **–$19.3K**; 1 sterile tech **+$68.2K** | Hire 1 sterile processing tech instead |
| 4 | 18 months of camera-driven preference cards and reorder levels? | **+$273.3K** net savings over 18 months | Pilot auto-adjusted preference cards, with surgeon review |
| 5 | Sell surgical parts from a lobby vending machine? *(comedy beat)* | Revenue collapses **$3.46M → $718.5K** | "Please don't." |

On top of these, the free-text router can pick from **~55 presets**: the five base scenarios plus 50 parameter variants (nurse uplift 5–30%, OR-3 par level 3–6, waste target 2–10%, horizons of 1–18 months).

---

## 5. Architecture

```
 Synthetic data sources            Calibration                Engine                    Interpretation          Clients
┌─────────────────────┐      ┌──────────────────┐     ┌────────────────────┐     ┌──────────────────┐    ┌────────────────┐
│ CV room telemetry   │      │ data_pipeline/   │     │ engine/            │     │ orchestrator/    │    │ web/ (Next.js) │
│ CV consumable audit │ ───► │ calibration_     │ ──► │ translators.py     │ ──► │ designer.py      │ ◄─►│ mcp_server/    │
│ EHR cases           │      │ summary.json     │     │ live_engine.py     │     │ interpreter.py   │    │  (Claude)      │
│ HR / staff shifts   │      │ (TwinBaseline)   │     │ sim/ (Rust DES)    │     │ FastAPI gateway  │    │ ios/ (SwiftUI) │
│ Inventory / stock   │      └──────────────────┘     └────────────────────┘     └──────────────────┘    └────────────────┘
└─────────────────────┘
```

### Contracts (frozen, `contracts/schemas.py` ↔ `contracts/types.ts`)
- **`TwinBaseline`**: the calibrated clinic.
- **`ExperimentSpec`**: scenario, horizon, seed, iterations, overrides, camera toggle.
- **`SimulationResult`**: baseline and scenario `MetricBand`s (mean, p10, p50, p90), plus bottleneck findings.
- **`EvidencePacket`**: the user-facing answer.
- Additive (2026-12-04): `ExperimentPreset`, `AskRequest`, `AskResponse` for free-text chat.

### Invariants
- **Single gateway:** web, MCP and iOS only talk to the orchestrator (`POST /api/simulate`, `POST /api/ask`). None of them import the engine.
- **`SIM_MODE=mock` always works.** It needs no Rust, no API key and no database.
- **Deterministic:** `seed=42`, and every random draw is keyed by (seed, iteration, day, purpose, room, case).
- **Interpreter fallback:** the interpreter produces narratives without an LLM key.

### Components

| Layer | Tech | Notes |
|---|---|---|
| Data pipeline | Python, Kaggle-shaped synthetic data | 7 CSVs, ~29K rows, 63 operating days, 4 planted causal signals |
| Database | PostgreSQL 17 (local); self-hosted Supabase planned | Generated `schema.sql` |
| Engine | Rust binary (`engine/sim`), JSON stdin → stdout | 4 rooms, turnover crew, tray par, sterile processing queue, waste |
| Orchestrator | FastAPI | Experiment Designer, Interpreter, `/api/ask` router (Claude Opus 5.5, low effort, enum-constrained) |
| MCP server | FastMCP over stdio | Tools: `list_clinic_scenarios`, `run_clinic_simulation` |
| Web | Next.js / React | Chat, simulation ticker, CV toggle, Evidence Packet visuals, live floorplan, marketing site |
| Twin animation | Three.js | Rendered OR timelapse loops, used by web and iOS |
| iOS | SwiftUI | Twin, Reports, Alerts and Settings tabs; web router running in JavaScriptCore |
| Access | Tailscale Serve (HTTPS :8443) | Private team access to the orchestrator |

---

## 6. Trust and safety design

- **No answer beats a wrong answer.** The LLM router can only choose an existing experiment ID (enum) or say "no match" and offer up to three suggestions. It never invents an experiment or a number.
- **Code decides closeness, not the model** (`designer.assess`):
  - A question whose period differs from the preset's by more than 10% never runs.
  - A size difference runs only within half a catalog step. A par level must match exactly.
  - Anything further away is offered as a suggestion and runs only on a click.
  - When a small gap does run, the answer says so.
- **Recommendations are gated.** A net gain under $5K, or a p10–p90 range that spans zero, gets no "act" recommendation.
- **Audit receipt** on every answer: iterations actually run, horizon, seed, runtime, engine mode, camera setting and data sources.
- **Provenance is explicit.** The data is synthetic, the causal signals are planted, and translators and tuning constants are hard-coded. The docs say so.

---

## 7. Status (as of 2026-12-04)

### Done and verified
- Data pipeline: 7 CSVs generated. Integrity and planted-signal checks pass. Postgres import matches row counts.
- Mock mode end to end: API, MCP (Claude Desktop) and web, with cameras on and off for all 5 scenarios.
- Live Rust engine: all scenarios run in 0.2–1.2 s at 10k iterations. The baseline arm reproduces the calibration within 2–10%.
- Live narratives for all 5 scenarios with cameras on and off. Repeat runs give identical packets.
- Free-text `/api/ask` router with ~55 presets. The web keyword router is the fallback when no API key is set.
- iPhone client, verified in the simulator against the live API. The bundled router passes the web router's 54 cases.
- `make check`: 103 tests passing.

### Open work

| Item | Owner | Notes |
|---|---|---|
| Demo host: `make engine`, `SIM_MODE=live`, keep the API running across reboots | Infra | Currently a transient user service |
| Engine fixes: par-level arm in the cameras-off OR-3 case, baseline differences between camera settings, possible double-counted instrument wait, ignored overrides | Isaac | See `progress.md` |
| Run `make ask-eval` (30 labelled questions against the real API) | Reed | Needs `ANTHROPIC_API_KEY` |
| Shared Supabase deployment | Reed | Local import verified |
| iOS: real-device test, report opening, notifications, remote push | Isaac | Push needs an Apple Developer key |
| Merge `feat/ios-client` | Team | |
| Check Kaggle license status for 2 sources before publishing processed data | Caden | Repo is public |
| Demo video and pitch | Jay | |

---

## 8. Team and lanes

| Lane | Owner | Path |
|---|---|---|
| Data pipeline | Caden | `data_pipeline/` |
| Infra / DB, orchestrator, MCP | Reed | `schema.sql`, `orchestrator/`, `mcp_server/` |
| Engine and calibration; iOS client | Isaac | `engine/`, `ios/` |
| Web UI, design, pitch | Jay | `web/` |
| Contracts | Shared (frozen, additive only) | `contracts/` |

---

## 9. Known limitations (say these before quoting a number)

- **Synthetic data.** Kaggle sources shape some distributions; the four causal signals are planted by construction.
- **Case volume is booked, not capacity-driven.** No scenario changes case counts. Money effects come from payroll, overtime and non-operating OR minutes priced at an assumed per-minute cost.
- **Hard-coded translators and hand-fitted tuning constants.** Experiment design is preset-based, not generated.
- **Mock and live numbers differ.** Mock values are hand-set; live values are what the model produces.
- **Iteration cap of 100k in live mode.** 1M runs exceed the MCP client's 60 s timeout.
- **Invented vending machine rates.**

---

## 10. Roadmap and proposal (post-demo)

1. **Real data connectors**: EHR (FHIR), HR (e.g. BambooHR-style APIs), inventory and the sponsor's OR camera feed, replacing the synthetic CSVs.
2. **LLM-designed experiments**: move from ~55 presets to experiments designed on the fly, with code-enforced validity checks like `designer.assess`.
3. **Automatic calibration**: refit the twin on a schedule and track how far it drifts.
4. **Scale-out engine**: run 1M+ iterations as async jobs that stream progress to chat clients.
5. **Proactive alerts**: the twin watches live data and flags emerging bottlenecks (the iOS Alerts tab is a prototype).
6. **Clinic-wide expansion**: beyond the OR, to pre-op, PACU, scheduling and dispatch.
7. **Implementation agent** (stretch): an agent that applies an accepted recommendation in the source system, for example a par-level change in inventory software.
8. **Room scanning proof** (stretch): a phone-scanned real room, tagged with CV and fed to the engine.

---

## 11. Running it

```bash
make setup                 # Python deps (pinned via requirements.lock)
SIM_MODE=mock make dev-api # orchestrator on :8000
make dev-mcp               # MCP server (see mcp_server/README.md for Claude Desktop config)
cd web && npm ci && npm run dev

# live engine
make engine && SIM_MODE=live make dev-api

make data-all              # regenerate synthetic data + calibration
make check                 # lint, format, tests
```

Key docs: `AGENTS.md` · `decisions.md` · `progress.md` · `engine/README.md` · `mcp_server/README.md` · `web/README.md` · `ios/README.md` · `data_pipeline/data/processed/DATA_DICTIONARY.md` · `docs/meetings/2026-12-02-kickoff-summary.md`
