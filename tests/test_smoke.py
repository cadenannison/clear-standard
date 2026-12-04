import asyncio

import pytest
from fastapi.testclient import TestClient

import orchestrator.main as api
from contracts.schemas import EvidencePacket, TwinBaseline
from mcp_server.server import mcp
from orchestrator.interpreter import CV_SOURCE

SCENARIO_IDS = [
    "or3_bottleneck",
    "fire_sarah",
    "add_staff_10pct",
    "cv_supply_savings",
    "vending_machine",
]

client = TestClient(api.app)


@pytest.fixture(autouse=True)
def hermetic_env(monkeypatch, tmp_path):
    monkeypatch.setenv("SIM_MODE", "mock")
    monkeypatch.setattr(api, "CALIBRATION_PATH", tmp_path / "calibration_summary.json")


def simulate(scenario_id: str, cv: bool, iterations: int = 10_000) -> EvidencePacket:
    response = client.post(
        "/api/simulate",
        json={"scenario_id": scenario_id, "include_cv_telemetry": cv, "iterations": iterations},
    )
    assert response.status_code == 200, response.text
    return EvidencePacket.model_validate(response.json())


def card(packet: EvidencePacket, label: str):
    return next(c for c in packet.delta_cards if c.label == label)


def test_health():
    body = client.get("/api/health").json()
    assert body == {"status": "ok", "sim_mode": "mock", "baseline_source": "default"}


def test_scenarios_returns_five():
    body = client.get("/api/scenarios").json()
    assert [s["scenario_id"] for s in body] == SCENARIO_IDS


@pytest.mark.parametrize("cv", [True, False])
@pytest.mark.parametrize("scenario_id", SCENARIO_IDS)
def test_simulate_returns_valid_evidence_packet(scenario_id, cv):
    packet = simulate(scenario_id, cv)
    receipt = packet.audit_receipt
    assert packet.scenario_id == scenario_id
    assert receipt.include_cv_telemetry is cv
    assert (CV_SOURCE in receipt.data_sources_used) is cv
    assert (receipt.iterations, receipt.seed, receipt.engine_mode) == (10_000, 42, "mock")
    assert receipt.horizon_days == (540 if scenario_id == "cv_supply_savings" else 90)
    assert packet.delta_cards and packet.top_bottlenecks
    assert [p.bucket for p in packet.chart_series] == ["p10", "p50", "p90"]
    for series in ("baseline_pct", "scenario_pct"):
        values = [getattr(p, series) for p in packet.chart_series]
        assert values == sorted(values)
    if not cv:
        assert all(b.source_system != "CV_SENSOR" for b in packet.top_bottlenecks)


@pytest.mark.parametrize("scenario_id", SCENARIO_IDS)
def test_simulate_is_deterministic(scenario_id):
    assert simulate(scenario_id, True) == simulate(scenario_id, True)


def test_or3_camera_telemetry_reveals_root_cause():
    on, off = simulate("or3_bottleneck", True), simulate("or3_bottleneck", False)
    assert "SKU-007" in on.plain_language_summary
    assert "end-of-day SKU-007 stockouts" in off.plain_language_summary
    assert "nothing proves staff leave the room mid-case" in off.plain_language_summary
    assert "13.8 min" in off.plain_language_summary
    assert card(on, "Mid-case supply run").baseline_value == "13.8 min"
    assert all(b.source_system != "CV_SENSOR" for b in off.top_bottlenecks)
    on_delay, off_delay = (card(p, "OR-3 PM Ortho avg delay") for p in (on, off))
    assert (on_delay.baseline_value, on_delay.scenario_value) == ("11.5 min", "3.2 min")
    assert (off_delay.baseline_value, off_delay.scenario_value) == ("11.5 min", "11.0 min")
    assert (on_delay.sentiment, off_delay.sentiment) == ("positive", "neutral")


def test_fire_sarah_conclusion_flips_with_camera_telemetry():
    on, off = simulate("fire_sarah", True), simulate("fire_sarah", False)
    assert on.headline != off.headline
    net_on, net_off = (
        card(on, "Net quarterly margin impact"),
        card(off, "Net quarterly margin impact"),
    )
    assert (net_on.scenario_value, net_on.sentiment) == ("-$148.5K", "negative")
    assert (net_off.scenario_value, net_off.sentiment) == ("$14.2K", "positive")
    cases, turnover = card(on, "Cases per quarter"), card(on, "Room turnover")
    assert (cases.baseline_value, cases.scenario_value) == ("561 cases", "476 cases")
    assert (turnover.baseline_value, turnover.scenario_value) == ("21.0 min", "28.8 min")
    assert "not gross revenue" in on.plain_language_summary
    assert card(on, "RN payroll (quarter)").sentiment == "positive"


def test_supply_waste_matches_verified_signal():
    packet = simulate("cv_supply_savings", True)
    assert card(packet, "Supply waste (18 months)").baseline_value == "$373.0K"
    assert card(packet, "Net savings (18 months)").scenario_value == "$289.0K"


@pytest.mark.parametrize(("cv", "scenario"), [(True, "8.9"), (False, "9.79")])
def test_staffing_baseline_daily_cases(cv, scenario):
    daily = card(simulate("add_staff_10pct", cv), "Cases per day (+10% RNs)")
    assert (daily.baseline_value, daily.scenario_value) == (
        "8.9 cases/day",
        f"{scenario} cases/day",
    )


def test_default_operating_hours_match_calibration():
    assert TwinBaseline.model_fields["operating_hours_per_day"].default == 12.0


def test_vending_shutdown_count_scales_with_iterations():
    assert "9,940 runs" in simulate("vending_machine", True).plain_language_summary
    assert "994 runs" in simulate("vending_machine", False, 1_000).plain_language_summary


def test_invalid_requests_are_rejected():
    assert client.post("/api/simulate", json={"scenario_id": "nope"}).status_code == 422
    too_small = {"scenario_id": "fire_sarah", "iterations": 5}
    assert client.post("/api/simulate", json=too_small).status_code == 422


def test_live_mode_reports_unwired_engine(monkeypatch):
    monkeypatch.setenv("SIM_MODE", "live")
    response = client.post("/api/simulate", json={"scenario_id": "fire_sarah"})
    assert response.status_code == 501
    assert "engine/live_engine.py" in response.json()["detail"]


def test_unknown_sim_mode_is_an_explicit_error(monkeypatch):
    monkeypatch.setenv("SIM_MODE", "lvie")
    response = client.post("/api/simulate", json={"scenario_id": "fire_sarah"})
    assert response.status_code == 500
    assert "SIM_MODE" in response.json()["detail"]


def test_baseline_loads_calibration_file_and_survives_a_corrupt_one():
    calibrated = TwinBaseline(
        clinic_name="Calibrated", distributions={}, probabilities={}, resources={}, economics={}
    )
    api.CALIBRATION_PATH.write_text(calibrated.model_dump_json(), encoding="utf-8")
    assert api._load_baseline().clinic_name == "Calibrated"
    api.CALIBRATION_PATH.write_text("{not json", encoding="utf-8")
    assert api._load_baseline() == api._default_baseline()
    simulate("or3_bottleneck", True)


def test_mcp_server_exposes_its_tools():
    names = {tool.name for tool in asyncio.run(mcp.list_tools())}
    assert names == {
        "list_clinic_scenarios",
        "run_clinic_simulation",
        "list_clinic_experiments",
        "ask_clinic_twin",
    }


def _capture_specs(monkeypatch) -> list:
    from engine.adapter import _run_mock

    specs = []

    def fake_run(baseline, spec):
        specs.append(spec)
        return _run_mock(spec)

    monkeypatch.setattr(api, "run_simulation", fake_run)
    return specs


def test_live_mode_caps_iterations_at_100k(monkeypatch):
    monkeypatch.setenv("SIM_MODE", "live")
    monkeypatch.delenv("LIVE_MAX_ITERATIONS", raising=False)
    specs = _capture_specs(monkeypatch)
    packet = simulate("cv_supply_savings", True, iterations=1_000_000)
    assert specs[-1].iterations == 100_000
    assert packet.audit_receipt.iterations == 100_000
    simulate("cv_supply_savings", True, iterations=50_000)
    assert specs[-1].iterations == 50_000


def test_live_cap_is_configurable(monkeypatch):
    monkeypatch.setenv("SIM_MODE", "live")
    monkeypatch.setenv("LIVE_MAX_ITERATIONS", "1000000")
    specs = _capture_specs(monkeypatch)
    simulate("or3_bottleneck", False, iterations=1_000_000)
    assert specs[-1].iterations == 1_000_000


def test_mock_mode_keeps_1m_iterations(monkeypatch):
    specs = _capture_specs(monkeypatch)
    simulate("or3_bottleneck", True, iterations=1_000_000)
    assert specs[-1].iterations == 1_000_000
