"""FastAPI gateway used by both the web UI and the MCP server."""

import json
import logging
import os
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from contracts.schemas import (
    AskRequest,
    AskResponse,
    DistributionParam,
    EvidencePacket,
    ExperimentPreset,
    ExperimentSpec,
    SimulateRequest,
    TwinBaseline,
)
from engine.adapter import SimModeError, get_sim_mode, run_simulation
from orchestrator import designer
from orchestrator.experiments import find_preset, presets_for_mode
from orchestrator.interpreter import build_evidence_packet

ROOT = Path(__file__).resolve().parents[1]
CALIBRATION_PATH = ROOT / "data_pipeline" / "data" / "processed" / "calibration_summary.json"
SCENARIOS_PATH = ROOT / "contracts" / "scenarios.json"
# 1M live runs take 18s to 2.5min and overrun the MCP client's 60s timeout (engine/README.md).
DEFAULT_LIVE_MAX_ITERATIONS = 100_000

load_dotenv(ROOT / ".env")
logger = logging.getLogger(__name__)


def _default_baseline() -> TwinBaseline:
    return TwinBaseline(
        distributions={
            "case_duration_min": DistributionParam(dist="lognormal", mean=95.0, std=35.0),
            "turnover_min": DistributionParam(dist="normal", mean=25.0, std=6.0),
            "delay_min": DistributionParam(dist="gamma", mean=9.0, std=8.0),
        },
        probabilities={"case_cancelled": 0.03, "staff_callout": 0.04, "stockout": 0.03},
        resources={
            "rn_circulator": 12,
            "scrub_tech": 8,
            "surgeon": 5,
            "anesthesiologist": 4,
            "sterile_processing_tech": 3,
            "or_coordinator": 3,
        },
        economics={"avg_reimbursement_usd": 6384.0, "rn_hourly_rate_usd": 59.0},
    )


def _load_baseline() -> TwinBaseline:
    """Calibrated baseline if the data pipeline produced a valid one, else the default."""
    if not CALIBRATION_PATH.exists():
        return _default_baseline()
    try:
        return TwinBaseline.model_validate_json(CALIBRATION_PATH.read_text(encoding="utf-8"))
    except (OSError, ValueError) as error:
        logger.warning("Ignoring unreadable calibration file %s: %s", CALIBRATION_PATH, error)
        return _default_baseline()


def _live_max_iterations() -> int:
    raw = os.getenv("LIVE_MAX_ITERATIONS", "").strip()
    if not raw:
        return DEFAULT_LIVE_MAX_ITERATIONS
    try:
        return max(int(raw), 100)
    except ValueError:
        logger.warning("Ignoring non-integer LIVE_MAX_ITERATIONS=%r", raw)
        return DEFAULT_LIVE_MAX_ITERATIONS


def _effective_iterations(requested: int, mode: str) -> int:
    """Clamp live runs so one request stays well inside client timeouts; mock is instant."""
    if mode != "live":
        return requested
    cap = _live_max_iterations()
    if requested > cap:
        logger.info("Capping live iterations from %d to %d", requested, cap)
        return cap
    return requested


def _load_scenarios() -> list[dict]:
    return json.loads(SCENARIOS_PATH.read_text(encoding="utf-8"))


app = FastAPI(title="Clinic Digital Twin Orchestrator", version="0.1.0")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


@app.get("/api/health")
def health() -> dict:
    try:
        mode = get_sim_mode()
    except SimModeError as error:
        raise HTTPException(status_code=500, detail=str(error)) from error
    calibrated = _load_baseline() != _default_baseline()
    return {
        "status": "ok",
        "sim_mode": mode,
        "baseline_source": "calibration_summary" if calibrated else "default",
    }


@app.get("/api/scenarios")
def scenarios() -> list[dict]:
    return _load_scenarios()


def _mode() -> str:
    try:
        return get_sim_mode()
    except SimModeError as error:
        raise HTTPException(status_code=500, detail=str(error)) from error


def _run(spec: ExperimentSpec) -> EvidencePacket:
    try:
        result = run_simulation(_load_baseline(), spec)
    except NotImplementedError as error:
        raise HTTPException(status_code=501, detail=str(error)) from error
    except SimModeError as error:
        raise HTTPException(status_code=500, detail=str(error)) from error
    return build_evidence_packet(spec.question, result, spec.overrides)


@app.post("/api/simulate", response_model=EvidencePacket)
def simulate(request: SimulateRequest) -> EvidencePacket:
    scenario = next((s for s in _load_scenarios() if s["scenario_id"] == request.scenario_id), None)
    if scenario is None:
        # "operations" has no base question; its experiments run through POST /api/ask.
        raise HTTPException(
            status_code=404,
            detail=f"{request.scenario_id!r} has no base scenario; use POST /api/ask.",
        )
    mode = _mode()
    return _run(
        ExperimentSpec(
            scenario_id=request.scenario_id,
            question=scenario["question"],
            include_cv_telemetry=request.include_cv_telemetry,
            iterations=_effective_iterations(request.iterations, mode),
            horizon_days=scenario["horizon_days"],
            overrides=scenario["overrides"],
        )
    )


@app.get("/api/experiments", response_model=list[ExperimentPreset])
def experiments() -> list[ExperimentPreset]:
    """The preset experiments this API can run in its current SIM_MODE."""
    return presets_for_mode(_mode())


@app.post("/api/ask", response_model=AskResponse)
def ask(request: AskRequest) -> AskResponse:
    """Free-text question -> one preset experiment (chosen by Claude) -> Evidence Packet."""
    mode = _mode()
    presets = presets_for_mode(mode)
    if request.experiment_id:
        preset = find_preset(request.experiment_id, mode)
        if preset is None:
            raise HTTPException(
                status_code=404,
                detail=f"No experiment {request.experiment_id!r} in SIM_MODE={mode}.",
            )
        router, message, suggestion_ids = "preset", "", []
    else:
        question = request.question.strip()
        if not question:
            raise HTTPException(status_code=422, detail="Give a question or an experiment_id.")
        route = designer.route(question, presets)
        router, message, suggestion_ids = route.router, route.message, route.suggestions
        preset = find_preset(route.experiment_id, mode) if route.experiment_id else None
        if preset is not None:
            fit = designer.assess(preset, route, request.include_cv_telemetry)
            message = fit.note
            if not fit.run:
                # Too far from the question to stand in for it: offer it first, run nothing.
                suggestion_ids = [preset.experiment_id, *suggestion_ids]
                preset = None

    suggestions = [p for i in dict.fromkeys(suggestion_ids) if (p := find_preset(i, mode))]
    if preset is None:
        if not suggestions:
            suggestions = [p for p in presets if not p.live_only]
        return AskResponse(matched=False, router=router, message=message, suggestions=suggestions)

    packet = _run(
        ExperimentSpec(
            scenario_id=preset.scenario_id,
            question=preset.question,
            include_cv_telemetry=request.include_cv_telemetry,
            iterations=_effective_iterations(request.iterations, mode),
            horizon_days=preset.horizon_days,
            overrides=preset.overrides,
        )
    )
    return AskResponse(
        matched=True,
        router=router,
        message=message,
        experiment=preset,
        suggestions=suggestions,
        packet=packet,
    )
