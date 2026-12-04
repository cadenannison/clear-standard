"""The wider catalog: operations levers and the new overrides on the original scenarios."""

from pathlib import Path

import pytest

from contracts.schemas import ExperimentSpec, SimulationResult, TwinBaseline
from engine import live_engine
from engine.translators import ROOMS, _operations_text, build_experiment

ROOT = Path(__file__).resolve().parents[1]
CALIBRATION = ROOT / "data_pipeline" / "data" / "processed" / "calibration_summary.json"

live_only = pytest.mark.skipif(
    not live_engine.DEFAULT_BINARY.is_file(), reason="live engine not built; run `make engine`"
)


@pytest.fixture(scope="module")
def baseline() -> TwinBaseline:
    return TwinBaseline.model_validate_json(CALIBRATION.read_text(encoding="utf-8"))


def spec(scenario: str, overrides: dict, cv: bool = True, days: int = 90) -> ExperimentSpec:
    return ExperimentSpec(
        scenario_id=scenario,
        question="q",
        include_cv_telemetry=cv,
        iterations=1_000,
        horizon_days=days,
        overrides=overrides,
    )


def run(baseline, scenario: str, overrides: dict, cv: bool = True) -> SimulationResult:
    return live_engine.run_live_simulation(baseline, spec(scenario, overrides, cv))


def change(result: SimulationResult, key: str) -> float:
    return result.scenario_metrics[key].mean - result.baseline_metrics[key].mean


# --- Translation (no simulator needed) -------------------------------------------------------


@pytest.mark.parametrize("room", ROOMS)
def test_closing_a_room_keeps_tray_and_cohort_on_the_right_room(baseline, room):
    arms = build_experiment(baseline, spec("operations", {"close_room": room})).arms
    closed = arms[1]
    assert len(closed["rooms"]) == len(ROOMS) - 1
    assert closed["staffing"]["min_present"] == len(ROOMS) - 1
    remaining = [r for r in ROOMS if r != room]
    for section in ("tray", "cohort"):
        if room == "OR-3":
            assert closed[section] is None
        else:
            assert remaining[closed[section]["room"]] == "OR-3"


def test_an_operations_experiment_needs_exactly_one_lever(baseline):
    for overrides in ({}, {"cancel_rate_scale": 0.5, "callout_scale": 0.5}):
        with pytest.raises(ValueError):
            build_experiment(baseline, spec("operations", overrides))


def test_lever_text_reads_naturally():
    assert _operations_text("cancel_rate_scale", 0.5) == "cut same-day cancellations by 50%"
    assert _operations_text("cancel_rate_scale", 1.5) == "raise same-day cancellations by 50%"
    assert _operations_text("start_delay_scale", 0.0) == "eliminate case start lateness"
    assert _operations_text("daily_cases_delta", 1) == "book 1 more case a day"
    assert _operations_text("daily_cases_delta", -2) == "book 2 fewer cases a day"
    assert _operations_text("turnover_delta_min", -5) == "make room turnover 5 min faster"
    assert _operations_text("sterile_tech_delta", -1) == "remove 1 sterile processing tech"
    assert _operations_text("close_room", "OR-2") == "close OR-2"


def test_sterile_techs_without_cameras_change_only_the_wage_bill(baseline):
    experiment = build_experiment(baseline, spec("operations", {"sterile_tech_delta": 1}, cv=False))
    assert experiment.arms[0]["sterile"] is None and experiment.arms[1]["sterile"] is None
    net = next(m for m in experiment.metrics if m.key == "net_ops_impact_usd")
    assert net.scenario.offset < 0


# --- Simulated direction of each lever -------------------------------------------------------


@live_only
def test_levers_move_the_metric_they_act_on(baseline):
    assert change(run(baseline, "operations", {"cancel_rate_scale": 0.5}), "quarterly_cases") > 0
    assert change(run(baseline, "operations", {"daily_cases_delta": 1}), "quarterly_cases") > 0
    assert change(run(baseline, "operations", {"close_room": "OR-4"}), "quarterly_cases") < 0
    assert change(run(baseline, "operations", {"turnover_delta_min": -5}), "turnover_min") < 0
    delay = run(baseline, "operations", {"start_delay_scale": 0.0})
    assert change(delay, "avg_start_delay_min") < 0
    techs = run(baseline, "operations", {"sterile_tech_delta": 1})
    assert change(techs, "instrument_wait_per_case_min") < 0


@live_only
def test_nurse_cuts_and_headcount_follow_the_override(baseline):
    cut = run(baseline, "add_staff_10pct", {"rn_circulator_pct_delta": -0.1}, cv=True)
    assert "sterile_alt_net_margin_impact_usd" in cut.scenario_metrics  # default compares
    alone = run(
        baseline,
        "add_staff_10pct",
        {"rn_circulator_count_delta": -1, "compare_sterile_tech_plus_1": False},
    )
    assert "sterile_alt_net_margin_impact_usd" not in alone.scenario_metrics
    assert "instrument_wait_min" in alone.scenario_metrics


@live_only
def test_sarah_variants_move_turnover_the_right_way(baseline):
    def turnover(change_name: str) -> float:
        result = run(baseline, "fire_sarah", {"key_employee_change": change_name})
        return change(result, "turnover_min")

    assert turnover("leave") > 0
    assert turnover("replace") > 0
    assert turnover("half_shifts") > 0
    assert turnover("all_shifts") < 0


@live_only
def test_lowering_the_par_level_is_described_as_a_cut(baseline):
    result = run(baseline, "or3_bottleneck", {"or3_sku007_par_level": 1})
    assert "Intervention: lower the OR-3 SKU-007 par level to 1." in result.raw_notes
    assert change(result, "avg_delay_min") > 0
