"""Live engine: runs an experiment on the compiled discrete-event simulator in engine/sim.

The simulator is a standalone binary that takes one JSON experiment on stdin and returns
metric bands on stdout. Build it with `make engine` (needs a Rust toolchain). Mock mode never
touches it. `engine/translators.py` holds the hardcoded demo mapping from the calibrated
baseline and the scenario to simulator inputs.
"""

import json
import os
import subprocess
import time
from pathlib import Path

from contracts.schemas import ExperimentSpec, MetricBand, SimulationResult, TwinBaseline
from engine.translators import Experiment, build_experiment

DEFAULT_BINARY = Path(__file__).resolve().parent / "sim" / "target" / "release" / "clinic-des"
BINARY_ENV = "CLINIC_DES_BIN"
TIMEOUT_SEC = 600
_ZERO = {"mean": 0.0, "p10": 0.0, "p50": 0.0, "p90": 0.0}


class LiveEngineUnavailableError(NotImplementedError):
    """The simulator binary is missing. The gateway reports NotImplementedError as HTTP 501."""


class LiveEngineError(RuntimeError):
    pass


def _binary() -> Path:
    path = Path(os.getenv(BINARY_ENV) or DEFAULT_BINARY)
    if not path.is_file():
        raise LiveEngineUnavailableError(
            f"Live engine binary not found at {path}. Build it with `make engine` "
            f"(see engine/live_engine.py), set {BINARY_ENV}, or run with SIM_MODE=mock."
        )
    return path


def _request(experiment: Experiment, spec: ExperimentSpec) -> dict:
    metrics = []
    for metric in experiment.metrics:
        metrics.append(metric.scenario.to_json(f"scenario.{metric.key}"))
        if metric.baseline is not None:
            metrics.append(metric.baseline.to_json(f"baseline.{metric.key}"))
    return {
        "iterations": spec.iterations,
        "days": experiment.days,
        "seed": spec.seed,
        "arms": experiment.arms,
        "metrics": metrics,
    }


def _run(request: dict) -> dict:
    try:
        done = subprocess.run(
            [str(_binary())],
            input=json.dumps(request),
            capture_output=True,
            text=True,
            timeout=TIMEOUT_SEC,
            check=False,
        )
    except subprocess.TimeoutExpired as error:
        raise LiveEngineError(f"Live engine timed out after {TIMEOUT_SEC} s.") from error
    if done.returncode != 0:
        raise LiveEngineError(f"Live engine failed: {done.stderr.strip() or done.returncode}")
    return json.loads(done.stdout)["metrics"]


def _band(values: dict, unit: str) -> MetricBand:
    digits = 0 if unit == "usd" else 2
    return MetricBand(unit=unit, **{k: round(values[k], digits) for k in _ZERO})


def run_live_simulation(baseline: TwinBaseline, spec: ExperimentSpec) -> SimulationResult:
    """Run `spec` against `baseline` on the compiled engine. Deterministic for a given seed."""
    experiment = build_experiment(baseline, spec)
    started = time.perf_counter()
    bands = _run(_request(experiment, spec))
    runtime_ms = round((time.perf_counter() - started) * 1000)

    means = {key: band["mean"] for key, band in bands.items()}
    for metric in experiment.metrics:
        means.setdefault(f"baseline.{metric.key}", 0.0)
    # Keys starting with "_" only feed the findings; they are not result metrics.
    shown = [m for m in experiment.metrics if not m.key.startswith("_")]
    return SimulationResult(
        scenario_id=spec.scenario_id,
        engine_mode="live",
        include_cv_telemetry=spec.include_cv_telemetry,
        iterations=spec.iterations,
        horizon_days=spec.horizon_days,
        seed=spec.seed,
        runtime_ms=runtime_ms,
        baseline_metrics={
            m.key: _band(bands.get(f"baseline.{m.key}", _ZERO), m.unit) for m in shown
        },
        scenario_metrics={m.key: _band(bands[f"scenario.{m.key}"], m.unit) for m in shown},
        top_bottlenecks=experiment.bottlenecks(means),
        raw_notes=experiment.notes(means),
    )
