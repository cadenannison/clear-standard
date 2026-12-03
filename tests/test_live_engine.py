"""Live engine tests. Skipped when the simulator binary has not been built (`make engine`)."""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import orchestrator.main as api
from contracts.schemas import EvidencePacket, ExperimentSpec, SimulationResult, TwinBaseline
from engine import live_engine
from engine.translators import build_experiment, ratio, total

ROOT = Path(__file__).resolve().parents[1]
CALIBRATION = ROOT / "data_pipeline" / "data" / "processed" / "calibration_summary.json"
SCENARIOS = {
    s["scenario_id"]: s for s in json.loads((ROOT / "contracts/scenarios.json").read_text())
}
ITERATIONS = 2_000

pytestmark = pytest.mark.skipif(
    not live_engine.DEFAULT_BINARY.is_file(), reason="live engine not built; run `make engine`"
)


@pytest.fixture(scope="module")
def baseline() -> TwinBaseline:
    return TwinBaseline.model_validate_json(CALIBRATION.read_text(encoding="utf-8"))


def spec_for(scenario_id: str, cv: bool, iterations: int = ITERATIONS) -> ExperimentSpec:
    scenario = SCENARIOS[scenario_id]
    return ExperimentSpec(
        scenario_id=scenario_id,
        question=scenario["question"],
        include_cv_telemetry=cv,
        iterations=iterations,
        horizon_days=scenario["horizon_days"],
        overrides=scenario["overrides"],
    )


@pytest.fixture(scope="module")
def results(baseline) -> dict[tuple[str, bool], SimulationResult]:
    return {
        (scenario_id, cv): live_engine.run_live_simulation(baseline, spec_for(scenario_id, cv))
        for scenario_id in SCENARIOS
        for cv in (True, False)
    }


def mean(result: SimulationResult, key: str, arm: str = "scenario") -> float:
    return getattr(result, f"{arm}_metrics")[key].mean


def test_every_scenario_returns_ordered_bands(results):
    for (scenario_id, cv), result in results.items():
        assert (result.engine_mode, result.seed, result.iterations) == ("live", 42, ITERATIONS)
        assert result.baseline_metrics.keys() == result.scenario_metrics.keys()
        assert result.scenario_metrics, scenario_id
        for band in [*result.baseline_metrics.values(), *result.scenario_metrics.values()]:
            assert band.p10 <= band.p50 <= band.p90
        if not cv:
            assert all(b.source_system != "CV_SENSOR" for b in result.top_bottlenecks)


def test_same_seed_replays_exactly_and_another_seed_differs(baseline):
    spec = spec_for("or3_bottleneck", True, 500)
    first = live_engine.run_live_simulation(baseline, spec)
    again = live_engine.run_live_simulation(baseline, spec)
    other = live_engine.run_live_simulation(baseline, spec.model_copy(update={"seed": 7}))
    assert first.scenario_metrics == again.scenario_metrics
    assert first.baseline_metrics == again.baseline_metrics
    assert first.scenario_metrics != other.scenario_metrics


def test_results_do_not_depend_on_thread_count(baseline):
    spec = spec_for("add_staff_10pct", True, 500)
    request = live_engine._request(build_experiment(baseline, spec), spec)
    assert live_engine._run(request | {"threads": 1}) == live_engine._run(request | {"threads": 5})


def test_baseline_arm_reproduces_the_calibration(baseline):
    """The tuning constants in engine/translators.py are fitted to these targets."""
    clinic = build_experiment(baseline, spec_for("add_staff_10pct", True)).arms[0]
    waste = build_experiment(baseline, spec_for("cv_supply_savings", True)).arms[0]["waste"]
    formulas = {
        "cases_per_day": total(0, "completed", 1 / 63),
        "delay": ratio(0, "delay_min", "completed"),
        "cohort_delay": ratio(0, "cohort_delay_min", "cohort_cases"),
        "stockout": ratio(0, "cohort_stockouts", "cohort_cases"),
        "supply_run": ratio(0, "supply_run_min", "supply_run_events"),
        "turnover": ratio(0, "turnover_min", "turnovers"),
        "wait": ratio(0, "instrument_wait_min", "instrument_wait_events"),
        "wait_share": ratio(0, "instrument_wait_events", "completed"),
        "waste_share": ratio(0, "waste_cases", "completed"),
        "waste_usd": total(0, "waste_usd"),
        "revenue": total(0, "revenue_usd"),
    }
    request = {
        "iterations": ITERATIONS,
        "days": 63,
        "seed": 42,
        "arms": [clinic | {"waste": waste}],
        "metrics": [f.to_json(key) for key, f in formulas.items()],
    }
    got = {key: band["mean"] for key, band in live_engine._run(request).items()}
    d, p, e = baseline.distributions, baseline.probabilities, baseline.economics
    sterile = baseline.cv_hidden_signals["sterile_processing_bottleneck"]
    targets = {
        "cases_per_day": (d["cases_per_day"].mean, 0.02),
        "delay": (d["case_delay_min"].mean, 0.10),
        "cohort_delay": (d["or3_pm_ortho_delay_min"].mean, 0.08),
        "stockout": (p["or3_pm_ortho_sku007_stockout"], 0.08),
        "supply_run": (d["or3_tray_supply_run_min"].mean, 0.02),
        "turnover": (d["turnover_min"].mean, 0.02),
        "wait": (d["instrument_wait_min"].mean, 0.08),
        "wait_share": (sterile["instrument_wait_events"] / e["completed_cases_90d"], 0.08),
        "waste_share": (p["preference_card_waste_case"], 0.03),
        "waste_usd": (e["waste_cost_90d_usd"], 0.04),
        "revenue": (e["revenue_90d_usd"], 0.02),
    }
    for key, (target, tolerance) in targets.items():
        assert got[key] == pytest.approx(target, rel=tolerance), key


def test_or3_cameras_connect_the_stockout_to_the_delay(results):
    on, off = results[("or3_bottleneck", True)], results[("or3_bottleneck", False)]
    assert mean(on, "avg_delay_min") < 0.6 * mean(on, "avg_delay_min", "baseline")
    assert mean(on, "sku007_stockout_rate_pct") == 0
    assert "supply_run_min" in on.scenario_metrics
    assert on.top_bottlenecks[0].source_system == "CV_SENSOR"
    # Back-office only: the stockout disappears but the modelled delay does not move.
    assert "supply_run_min" not in off.scenario_metrics
    assert mean(off, "sku007_stockout_rate_pct") == 0
    assert mean(off, "avg_delay_min") == mean(off, "avg_delay_min", "baseline")


def test_fire_sarah_conclusion_flips_with_cameras(results):
    on, off = results[("fire_sarah", True)], results[("fire_sarah", False)]
    assert mean(on, "turnover_min") > mean(on, "turnover_min", "baseline") + 3
    assert on.scenario_metrics["net_quarterly_impact_usd"].p90 < 0
    assert off.scenario_metrics["net_quarterly_impact_usd"].p10 > 0
    saved = mean(off, "rn_payroll_usd", "baseline") - mean(off, "rn_payroll_usd")
    assert saved == pytest.approx(30_618, rel=0.02)


def test_sterile_tech_beats_more_nurses(results):
    on, off = results[("add_staff_10pct", True)], results[("add_staff_10pct", False)]
    assert on.scenario_metrics["net_margin_impact_usd"].p90 < 0
    assert on.scenario_metrics["sterile_alt_net_margin_impact_usd"].p10 > 0
    assert mean(on, "sterile_alt_instrument_wait_min") < mean(on, "instrument_wait_min")
    assert not any(
        key.startswith(("sterile_alt", "instrument", "_")) for key in off.scenario_metrics
    )


def test_preference_cards_need_cameras(results):
    on, off = results[("cv_supply_savings", True)], results[("cv_supply_savings", False)]
    assert mean(on, "supply_waste_cost_usd", "baseline") == pytest.approx(373_219, rel=0.04)
    assert mean(on, "net_savings_usd") > 200_000
    assert mean(off, "net_savings_usd") == 0


def test_vending_machine_gets_the_clinic_shut_down(results):
    for cv in (True, False):
        result = results[("vending_machine", cv)]
        assert mean(result, "regulatory_shutdown_prob_pct") > 95
        assert mean(result, "regulatory_shutdown_prob_pct", "baseline") < 2
        assert mean(result, "quarterly_revenue_usd") < 0.5 * mean(
            result, "quarterly_revenue_usd", "baseline"
        )
        assert ("sterility_breach_prob_pct" in result.scenario_metrics) is cv


def test_gateway_serves_live_results(monkeypatch):
    monkeypatch.setenv("SIM_MODE", "live")
    client = TestClient(api.app)
    for cv in (True, False):
        body = {"scenario_id": "fire_sarah", "include_cv_telemetry": cv, "iterations": 500}
        response = client.post("/api/simulate", json=body)
        assert response.status_code == 200, response.text
        packet = EvidencePacket.model_validate(response.json())
        assert packet.audit_receipt.engine_mode == "live"
        assert packet.delta_cards and packet.chart_series


def test_missing_binary_is_reported_as_not_built(monkeypatch, tmp_path):
    monkeypatch.setenv("SIM_MODE", "live")
    monkeypatch.setenv(live_engine.BINARY_ENV, str(tmp_path / "absent"))
    response = TestClient(api.app).post("/api/simulate", json={"scenario_id": "fire_sarah"})
    assert response.status_code == 501
    assert "make engine" in response.json()["detail"]
