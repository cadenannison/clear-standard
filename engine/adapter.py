"""Routes a simulation to the mock fixtures or the live engine based on SIM_MODE."""

import os
from dataclasses import dataclass

from contracts.schemas import (
    BottleneckFinding,
    ExperimentSpec,
    MetricBand,
    ScenarioId,
    SimulationResult,
    TwinBaseline,
)
from engine.live_engine import run_live_simulation

VENDING_SHUTDOWN_PROB = 0.994


class SimModeError(ValueError):
    pass


def get_sim_mode() -> str:
    mode = os.getenv("SIM_MODE", "mock").strip().lower() or "mock"
    if mode not in ("mock", "live"):
        raise SimModeError(f"Unknown SIM_MODE={mode!r}; expected 'mock' or 'live'.")
    return mode


def run_simulation(baseline: TwinBaseline, spec: ExperimentSpec) -> SimulationResult:
    if get_sim_mode() == "live":
        return run_live_simulation(baseline, spec)
    return _run_mock(spec)


@dataclass(frozen=True)
class _Metric:
    unit: str
    baseline: float
    scenario: float


@dataclass(frozen=True)
class _Fixture:
    metrics: dict[str, _Metric]
    bottlenecks: list[tuple[str, str, float, str]]
    notes: list[str]
    runtime_ms: int


def _band(value: float, unit: str, rel_spread: float) -> MetricBand:
    half_width = abs(value) * rel_spread
    p10, p90 = value - half_width, value + half_width
    if unit == "pct":
        p10, p90 = max(p10, 0.0), min(p90, 100.0)
    return MetricBand(mean=value, p10=round(p10, 2), p50=value, p90=round(p90, 2), unit=unit)


_FIXTURES: dict[tuple[ScenarioId, bool], _Fixture] = {
    ("or3_bottleneck", True): _Fixture(
        metrics={
            "avg_delay_min": _Metric("min", 11.5, 3.2),
            "supply_run_min": _Metric("min", 13.8, 1.1),
            "sku007_stockout_rate_pct": _Metric("pct", 38.0, 3.0),
            "on_time_start_pct": _Metric("pct", 54.0, 86.0),
            "overtime_cost_usd": _Metric("usd", 48_600, 21_300),
        },
        bottlenecks=[
            (
                "CV_SENSOR",
                "OR-3 staff_exit_supply_run",
                0.92,
                "Cameras see staff leaving OR-3 mid-case for 13.8 min to fetch supplies; "
                "audio flags a missing arthroscopy tray.",
            ),
            (
                "SUPPLY_CHAIN",
                "SKU-007 Arthroscopy Instrument Tray",
                0.87,
                "Under-provisioned par level in OR-3 causes stockouts on 38% of afternoon "
                "Orthopedic cases.",
            ),
            (
                "EHR",
                "TURNOVER_DELAY reason code",
                0.35,
                "The EHR files these supply stockouts under a generic turnover delay.",
            ),
        ],
        notes=["Intervention: raise OR-3 SKU-007 par level to 4 with auto-reorder."],
        runtime_ms=1840,
    ),
    ("or3_bottleneck", False): _Fixture(
        metrics={
            "avg_delay_min": _Metric("min", 11.5, 11.0),
            "on_time_start_pct": _Metric("pct", 54.0, 55.5),
            "overtime_cost_usd": _Metric("usd", 48_600, 47_200),
        },
        bottlenecks=[
            (
                "SUPPLY_CHAIN",
                "SKU-007 end-of-day stockouts",
                0.38,
                "The ERP logs SKU-007 stockouts at end of day, with no link to any case or delay.",
            ),
            (
                "EHR",
                "OR-3 TURNOVER_DELAY",
                0.41,
                "Afternoon OR-3 Orthopedic cases carry a generic turnover delay code with "
                "no recorded cause.",
            ),
            (
                "STAFFING",
                "Afternoon shift block",
                0.22,
                "Delays cluster after noon, but shift logs do not explain why.",
            ),
        ],
        notes=[
            "The ERP logs end-of-day SKU-007 stockouts and the EHR logs a generic TURNOVER_DELAY.",
            "Without camera telemetry there is no causal link proving mid-case room exits, and "
            "the 13.8 min surgical stall seen with cameras on cannot be quantified.",
        ],
        runtime_ms=1210,
    ),
    ("fire_sarah", True): _Fixture(
        metrics={
            "quarterly_cases": _Metric("cases", 561, 476),
            "turnover_min": _Metric("min", 21.0, 28.8),
            "float_assist_coverage_pct": _Metric("pct", 100.0, 35.0),
            "quarterly_revenue_usd": _Metric("usd", 3_460_000, 2_936_000),
            "rn_payroll_usd": _Metric("usd", 368_400, 337_700),
            "net_quarterly_impact_usd": _Metric("usd", 0, -148_500),
        },
        bottlenecks=[
            (
                "CV_SENSOR",
                "EMP-014 Sarah Chen",
                0.95,
                "Cameras show Sarah performs 65% of cross-room float assists.",
            ),
            (
                "STAFFING",
                "OR turnover",
                0.85,
                "Without that float coverage, turnover rises from 21.0 to 28.8 min.",
            ),
            (
                "HR",
                "EMP-014 job record",
                0.40,
                "HR lists a standard RN circulator with no leadership title.",
            ),
        ],
        notes=[
            "Net quarterly margin impact (not gross revenue) = ~$30.7K payroll saved minus "
            "$179.2K contribution margin lost on 85 fewer cases."
        ],
        runtime_ms=2130,
    ),
    ("fire_sarah", False): _Fixture(
        metrics={
            "quarterly_cases": _Metric("cases", 561, 557),
            "turnover_min": _Metric("min", 21.0, 21.3),
            "quarterly_revenue_usd": _Metric("usd", 3_460_000, 3_435_300),
            "rn_payroll_usd": _Metric("usd", 368_400, 337_700),
            "net_quarterly_impact_usd": _Metric("usd", 0, 14_200),
        },
        bottlenecks=[
            (
                "HR",
                "RN circulator pool",
                0.15,
                "EMP-014 appears as 1 of 12 interchangeable RN circulators.",
            ),
            (
                "STAFFING",
                "Backfill overtime",
                0.20,
                "Remaining RNs absorb the vacated shifts with modest overtime.",
            ),
        ],
        notes=[
            "Net quarterly margin impact (not gross revenue) = ~$30.7K payroll saved minus "
            "$16.5K backfill overtime and lost margin."
        ],
        runtime_ms=1330,
    ),
    ("add_staff_10pct", True): _Fixture(
        metrics={
            "cases_per_day": _Metric("cases/day", 8.9, 8.9),
            "instrument_wait_min": _Metric("min", 11.0, 11.0),
            "net_margin_impact_usd": _Metric("usd", 0, -34_200),
            "sterile_alt_cases_per_day": _Metric("cases/day", 8.9, 10.3),
            "sterile_alt_instrument_wait_min": _Metric("min", 11.0, 3.1),
            "sterile_alt_net_margin_impact_usd": _Metric("usd", 0, 192_000),
        },
        bottlenecks=[
            (
                "CV_SENSOR",
                "instrument_wait events",
                0.90,
                "On high-volume days, rooms sit waiting about 11 min for sterile instruments.",
            ),
            (
                "STAFFING",
                "Sterile processing (3 techs)",
                0.84,
                "Sterile turnaround caps throughput; one more tech unlocks 1.4 cases/day.",
            ),
            (
                "HR",
                "RN circulator headcount",
                0.15,
                "RN coverage is already adequate outside turnovers.",
            ),
        ],
        notes=["'sterile_alt_*' metrics redirect the +10% RN budget to 1 sterile processing tech."],
        runtime_ms=2460,
    ),
    ("add_staff_10pct", False): _Fixture(
        metrics={
            "cases_per_day": _Metric("cases/day", 8.9, 9.79),
            "net_margin_impact_usd": _Metric("usd", 0, 79_400),
        },
        bottlenecks=[
            (
                "STAFFING",
                "RN circulator headcount",
                0.45,
                "Schedules imply nursing is the constraint, so throughput is scaled linearly.",
            ),
            (
                "EHR",
                "TURNOVER_DELAY",
                0.30,
                "Delay codes do not separate sterile processing waits from nursing work.",
            ),
        ],
        notes=["Assumes throughput scales linearly with RN headcount; nothing observed tests it."],
        runtime_ms=1280,
    ),
    ("cv_supply_savings", True): _Fixture(
        metrics={
            "supply_waste_cost_usd": _Metric("usd", 373_000, 84_000),
            "opened_unused_rate_pct": _Metric("pct", 22.1, 4.9),
            "supply_spend_usd": _Metric("usd", 2_610_000, 2_321_000),
            "net_savings_usd": _Metric("usd", 0, 289_000),
        },
        bottlenecks=[
            (
                "CV_SENSOR",
                "Opened-but-unused consumables",
                0.91,
                "Cameras see 22.1% of opened high-cost consumables go unused.",
            ),
            (
                "SUPPLY_CHAIN",
                "Surgical preference cards",
                0.78,
                "Stale preference cards keep pulling items surgeons no longer use.",
            ),
            (
                "EHR",
                "Orthopedics and Cardiology cases",
                0.50,
                "Waste concentrates in the two highest-cost service lines.",
            ),
        ],
        notes=["Preference cards and reorder levels auto-adjust toward a 5% waste target."],
        runtime_ms=3920,
    ),
    ("cv_supply_savings", False): _Fixture(
        metrics={
            "supply_waste_cost_usd": _Metric("usd", 41_000, 39_500),
            "supply_spend_usd": _Metric("usd", 2_610_000, 2_608_500),
            "net_savings_usd": _Metric("usd", 0, 1_500),
        },
        bottlenecks=[
            (
                "SUPPLY_CHAIN",
                "ERP pull records",
                0.12,
                "The ERP records items pulled, not items opened and discarded in the room.",
            ),
        ],
        notes=["In-room waste is invisible without point-of-care detection."],
        runtime_ms=2050,
    ),
    ("vending_machine", True): _Fixture(
        metrics={
            "quarterly_revenue_usd": _Metric("usd", 3_460_000, 420),
            "regulatory_shutdown_prob_pct": _Metric("pct", 0.2, 99.4),
            "malpractice_exposure_usd": _Metric("usd", 250_000, 18_400_000),
            "sterility_breach_prob_pct": _Metric("pct", 0.4, 84.0),
        },
        bottlenecks=[
            (
                "CV_SENSOR",
                "Lobby vending machine",
                1.0,
                "Simulated camera feed shows sterility breached on 84% of dispensed parts.",
            ),
            (
                "EHR",
                "CMS compliance",
                0.99,
                "Selling surgical parts to patients triggers regulatory shutdown.",
            ),
            (
                "SUPPLY_CHAIN",
                "Implant chain of custody",
                0.90,
                "Lot traceability ends at the vending coil.",
            ),
        ],
        notes=["Do not install the vending machine."],
        runtime_ms=990,
    ),
    ("vending_machine", False): _Fixture(
        metrics={
            "quarterly_revenue_usd": _Metric("usd", 3_460_000, 420),
            "regulatory_shutdown_prob_pct": _Metric("pct", 0.2, 99.4),
            "malpractice_exposure_usd": _Metric("usd", 250_000, 18_400_000),
        },
        bottlenecks=[
            (
                "EHR",
                "CMS compliance",
                0.99,
                "Selling surgical parts to patients triggers regulatory shutdown.",
            ),
            (
                "SUPPLY_CHAIN",
                "Implant chain of custody",
                0.90,
                "Lot traceability ends at the vending coil.",
            ),
        ],
        notes=["Back-office data alone is enough to rule this out."],
        runtime_ms=720,
    ),
}

# Back-office-only runs see less of the causal picture, so their bands are wider.
_SPREAD_WITH_CV = 0.08
_SPREAD_WITHOUT_CV = 0.18


def _run_mock(spec: ExperimentSpec) -> SimulationResult:
    """Golden fixtures: values do not depend on baseline, seed, iterations or overrides."""
    fixture = _FIXTURES[(spec.scenario_id, spec.include_cv_telemetry)]
    spread = _SPREAD_WITH_CV if spec.include_cv_telemetry else _SPREAD_WITHOUT_CV
    notes = list(fixture.notes)
    if spec.scenario_id == "vending_machine":
        shutdowns = round(VENDING_SHUTDOWN_PROB * spec.iterations)
        notes.insert(
            0,
            f"Across {spec.iterations:,} simulated timelines, regulators shut down the clinic "
            f"in {shutdowns:,} runs. Please don't.",
        )
    return SimulationResult(
        scenario_id=spec.scenario_id,
        engine_mode="mock",
        include_cv_telemetry=spec.include_cv_telemetry,
        iterations=spec.iterations,
        horizon_days=spec.horizon_days,
        seed=spec.seed,
        runtime_ms=fixture.runtime_ms,
        baseline_metrics={
            key: _band(m.baseline, m.unit, spread) for key, m in fixture.metrics.items()
        },
        scenario_metrics={
            key: _band(m.scenario, m.unit, spread) for key, m in fixture.metrics.items()
        },
        top_bottlenecks=[
            BottleneckFinding(source_system=s, entity=e, impact_score=i, summary=t)
            for s, e, i, t in fixture.bottlenecks
        ],
        raw_notes=notes,
    )
