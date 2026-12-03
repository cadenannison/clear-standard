"""FastAPI gateway used by both the web UI and the MCP server."""

import json
import logging
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware

from contracts.schemas import (
    DistributionParam,
    EvidencePacket,
    ExperimentSpec,
    SimulateRequest,
    TwinBaseline,
)
from engine.adapter import SimModeError, get_sim_mode, run_simulation
from orchestrator.interpreter import build_evidence_packet

ROOT = Path(__file__).resolve().parents[1]
CALIBRATION_PATH = ROOT / "data_pipeline" / "data" / "processed" / "calibration_summary.json"
SCENARIOS_PATH = ROOT / "contracts" / "scenarios.json"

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


@app.post("/api/simulate", response_model=EvidencePacket)
def simulate(request: SimulateRequest) -> EvidencePacket:
    scenario = next(s for s in _load_scenarios() if s["scenario_id"] == request.scenario_id)
    spec = ExperimentSpec(
        scenario_id=request.scenario_id,
        question=scenario["question"],
        include_cv_telemetry=request.include_cv_telemetry,
        iterations=request.iterations,
        horizon_days=scenario["horizon_days"],
        overrides=scenario["overrides"],
    )
    try:
        result = run_simulation(_load_baseline(), spec)
    except NotImplementedError as error:
        raise HTTPException(status_code=501, detail=str(error)) from error
    except SimModeError as error:
        raise HTTPException(status_code=500, detail=str(error)) from error
    return build_evidence_packet(spec.question, result)
