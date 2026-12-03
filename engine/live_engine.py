"""Hook point for the live DES / Monte Carlo engine (owner: Isaac)."""

from contracts.schemas import ExperimentSpec, SimulationResult, TwinBaseline


def run_live_simulation(baseline: TwinBaseline, spec: ExperimentSpec) -> SimulationResult:
    """Run `spec` against `baseline` on the real engine.

    To wire in a Python or Rust engine:
      1. Translate `baseline` (distributions, probabilities, resources, economics,
         cv_hidden_signals) and `spec.overrides` into engine inputs.
      2. When `spec.include_cv_telemetry` is False, ignore `cv_hidden_signals` and every
         CV-derived parameter, and emit no `CV_SENSOR` bottlenecks.
      3. Run `spec.iterations` over `spec.horizon_days` with `spec.seed` (deterministic).
         For Rust, call it through PyO3 or a subprocess that returns JSON.
      4. Return a `SimulationResult` with `engine_mode="live"`. Reuse the metric keys in
         `orchestrator.interpreter.METRIC_CATALOG` so cards get proper labels and sentiment,
         and the primary metric in `orchestrator.interpreter.PRIMARY_METRIC` for the chart.
      5. Run with `SIM_MODE=live`.
    """
    raise NotImplementedError(
        "Live engine is not wired in yet. Implement run_live_simulation() in "
        "engine/live_engine.py (see its docstring), or run with SIM_MODE=mock."
    )
