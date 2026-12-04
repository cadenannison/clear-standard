"""Free-text chat: the preset catalog, POST /api/ask and the Claude router (with a fake client)."""

import json
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

import orchestrator.main as api
from contracts.schemas import AskResponse
from engine import live_engine
from orchestrator import designer
from orchestrator.experiments import all_presets, presets_for_mode

client = TestClient(api.app)
REAL_CALIBRATION = api.CALIBRATION_PATH
BASE_IDS = [
    "or3_bottleneck",
    "fire_sarah",
    "add_staff_10pct",
    "cv_supply_savings",
    "vending_machine",
]
# Override keys the live translators read (engine/translators.py) or that the base presets carry.
KNOWN_OVERRIDES = {
    "or3_sku007_par_level",
    "auto_reorder_trigger",
    "remove_employee_id",
    "rn_circulator_delta",
    "rn_circulator_pct_delta",
    "compare_sterile_tech_plus_1",
    "cv_auto_preference_cards",
    "target_waste_rate",
    "vending_machine_mode",
    "sterility_breach_prob",
    "key_employee_change",
    "rn_circulator_count_delta",
    # operations levers
    "cancel_rate_scale",
    "daily_cases_delta",
    "turnover_delta_min",
    "start_delay_scale",
    "close_room",
    "callout_scale",
    "sterile_tech_delta",
}
live_only = pytest.mark.skipif(
    not live_engine.DEFAULT_BINARY.is_file(), reason="live engine not built; run `make engine`"
)


class FakeClient:
    """Stands in for anthropic.Anthropic: records the request, returns a canned answer."""

    def __init__(self, answer: dict | None = None, stop_reason: str = "end_turn"):
        self.calls: list[dict] = []
        text = json.dumps(answer or {})
        response = SimpleNamespace(
            stop_reason=stop_reason, content=[SimpleNamespace(type="text", text=text)]
        )

        def create(**kwargs):
            self.calls.append(kwargs)
            return response

        self.beta = SimpleNamespace(messages=SimpleNamespace(create=create))


def _no_credentials():
    raise TypeError("Could not resolve authentication method.")


@pytest.fixture(autouse=True)
def hermetic(monkeypatch, tmp_path):
    monkeypatch.setenv("SIM_MODE", "mock")
    monkeypatch.setattr(api, "CALIBRATION_PATH", tmp_path / "calibration_summary.json")
    # Never call the real API from tests, even when ANTHROPIC_API_KEY is set.
    monkeypatch.setattr(designer, "_client", _no_credentials)


def go_live(monkeypatch):
    """Live runs need the real calibrated baseline (`make data-all`)."""
    monkeypatch.setenv("SIM_MODE", "live")
    monkeypatch.setattr(api, "CALIBRATION_PATH", REAL_CALIBRATION)


def use_answer(monkeypatch, **answer) -> FakeClient:
    defaults = {"asked_horizon_days": 0, "asked_amount": 0, "cameras": "unspecified"}
    fake = FakeClient({"reply": "", "suggestions": [], **defaults, **answer})
    monkeypatch.setattr(designer, "_client", lambda: fake)
    return fake


def ask(**body) -> AskResponse:
    response = client.post("/api/ask", json=body)
    assert response.status_code == 200, response.text
    return AskResponse.model_validate(response.json())


# --- Catalog --------------------------------------------------------------------------------


def test_catalog_has_unique_preset_ids():
    ids = [p.experiment_id for p in all_presets()]
    assert len(ids) == len(set(ids)) >= 50
    assert ids[:5] == BASE_IDS


def test_base_presets_mirror_scenarios_json():
    scenarios = {s["scenario_id"]: s for s in client.get("/api/scenarios").json()}
    for preset in all_presets()[:5]:
        row = scenarios[preset.experiment_id]
        assert not preset.live_only
        assert (preset.question, preset.horizon_days, preset.overrides) == (
            row["question"],
            row["horizon_days"],
            row["overrides"],
        )


def test_variants_use_only_overrides_the_engine_knows():
    for preset in all_presets():
        assert set(preset.overrides) <= KNOWN_OVERRIDES, preset.experiment_id


def test_mock_mode_offers_only_the_base_presets(monkeypatch):
    assert [p["experiment_id"] for p in client.get("/api/experiments").json()] == BASE_IDS
    monkeypatch.setenv("SIM_MODE", "live")
    assert len(client.get("/api/experiments").json()) == len(all_presets())


# --- POST /api/ask ---------------------------------------------------------------------------


def test_experiment_id_runs_the_preset_without_the_router():
    res = ask(experiment_id="fire_sarah", include_cv_telemetry=False)
    assert res.matched and res.router == "preset"
    assert res.packet.scenario_id == "fire_sarah"
    assert res.packet.audit_receipt.include_cv_telemetry is False


def test_variant_is_refused_in_mock_mode():
    response = client.post("/api/ask", json={"experiment_id": "add_rn_20pct_180d"})
    assert response.status_code == 404


def test_question_or_experiment_id_is_required():
    assert client.post("/api/ask", json={"question": "  "}).status_code == 422


def test_routed_question_runs_the_chosen_preset(monkeypatch):
    use_answer(monkeypatch, experiment_id="or3_bottleneck", suggestions=["fire_sarah"])
    res = ask(question="why is room 3 always behind in the afternoon?", iterations=1_000)
    assert res.matched and res.router == "claude"
    assert res.experiment.experiment_id == "or3_bottleneck"
    assert res.packet.question == res.experiment.question
    assert [s.experiment_id for s in res.suggestions] == ["fire_sarah"]


def test_no_match_returns_the_reply_and_suggestions(monkeypatch):
    use_answer(
        monkeypatch,
        experiment_id="none",
        reply="The twin does not model parking.",
        suggestions=["vending_machine"],
    )
    res = ask(question="how many parking spots do we need?")
    assert not res.matched and res.packet is None
    assert res.message == "The twin does not model parking."
    assert [s.experiment_id for s in res.suggestions] == ["vending_machine"]


def test_without_credentials_the_router_is_unavailable():
    res = ask(question="what if we add more nurses?")
    assert not res.matched and res.router == "unavailable"
    assert "ANTHROPIC_API_KEY" in res.message
    assert [s.experiment_id for s in res.suggestions] == BASE_IDS


def test_live_variant_quotes_its_own_numbers(monkeypatch):
    if not live_engine.DEFAULT_BINARY.is_file():
        pytest.skip("live engine not built; run `make engine`")
    go_live(monkeypatch)
    use_answer(
        monkeypatch, experiment_id="add_rn_20pct_180d", asked_horizon_days=182, asked_amount=18
    )
    res = ask(question="what if we hired about 18% more nurses for half a year?", iterations=1_000)
    assert res.experiment.experiment_id == "add_rn_20pct_180d"
    assert res.message == (
        "You asked about 18% more nurses; this ran the nearest prepared experiment, "
        "20% more nurses."
    )
    text = res.packet.headline + res.packet.plain_language_summary
    assert "20% more RNs" in text and "10%" not in text
    assert res.packet.audit_receipt.horizon_days == 180


@live_only
@pytest.mark.parametrize("cv", [True, False])
def test_every_live_preset_runs(monkeypatch, cv):
    go_live(monkeypatch)
    for preset in all_presets():
        res = ask(experiment_id=preset.experiment_id, include_cv_telemetry=cv, iterations=500)
        assert res.packet.audit_receipt.horizon_days == preset.horizon_days
        assert not res.packet.recommendation.startswith("Review the metric"), preset.experiment_id


# --- designer.route --------------------------------------------------------------------------


def test_route_request_constrains_the_answer_to_the_catalog(monkeypatch):
    fake = use_answer(monkeypatch, experiment_id="vending_machine")
    presets = presets_for_mode("live")
    designer.route("vending machine in the lobby?", presets)
    (call,) = fake.calls
    schema = call["output_config"]["format"]["schema"]
    assert schema["properties"]["experiment_id"]["enum"] == [
        *[p.experiment_id for p in presets],
        "none",
    ]
    assert call["model"] == "claude-haiku-5-5"
    assert call["output_config"]["effort"] == "low"
    assert "fallbacks" not in call  # Claude Haiku 5.5 has no server-side fallback
    assert call["messages"] == [{"role": "user", "content": "vending machine in the lobby?"}]
    assert all(p.experiment_id in call["system"][0]["text"] for p in presets)


def test_route_ignores_ids_outside_the_catalog(monkeypatch):
    use_answer(monkeypatch, experiment_id="made_up", suggestions=["made_up", "fire_sarah"])
    route = designer.route("q", presets_for_mode("mock"))
    assert route.experiment_id is None and route.suggestions == ["fire_sarah"]


def test_route_treats_a_refusal_as_unavailable(monkeypatch):
    monkeypatch.setattr(designer, "_client", lambda: FakeClient(stop_reason="refusal"))
    assert designer.route("q", presets_for_mode("mock")).router == "unavailable"


# --- How close a preset must be to run (code, not the model, decides) ------------------------


def preset(experiment_id: str):
    return next(p for p in all_presets() if p.experiment_id == experiment_id)


def fit(experiment_id: str, cameras_on: bool = True, **asked):
    return designer.assess(
        preset(experiment_id), designer.Route("claude", experiment_id, **asked), cameras_on
    )


def test_exact_match_runs_without_a_note():
    assert fit("add_rn_20pct_180d", asked_horizon_days=180, asked_amount=20) == designer.Fit(True)
    assert fit("fire_sarah") == designer.Fit(True)  # nothing named: nothing to compare


def test_small_size_gap_runs_with_a_note():
    result = fit("add_staff_10pct", asked_amount=12)
    assert result.run and "12% more nurses" in result.note and "10% more nurses" in result.note


def test_period_gap_is_offered_not_run():
    result = fit("fire_sarah", asked_horizon_days=120)
    assert not result.run
    assert "4 months" in result.note and "3 months" in result.note


def test_large_size_gap_and_other_par_level_are_offered_not_run():
    assert not fit("add_rn_15pct_90d", asked_amount=10.5).run
    assert not fit("cv_waste_3pct_365d", asked_amount=4.5).run
    assert not fit("or3_par6_90d", asked_amount=7).run
    assert fit("cv_waste_3pct_365d", asked_amount=3.5).run


def test_cuts_are_signed_and_match_only_cuts():
    result = fit("cut_rn_10pct_90d", asked_amount=-10)
    assert result == designer.Fit(True)
    result = fit("cut_rn_10pct_90d", asked_amount=-12)
    assert result.run and "12% fewer nurses" in result.note and "10% fewer nurses" in result.note
    offer = fit("add_staff_10pct", asked_amount=-10)
    assert not offer.run
    assert "10% fewer nurses" in offer.note and "10% more nurses" in offer.note


def test_headcounts_must_match_exactly():
    assert fit("rn_plus2_90d", asked_amount=2) == designer.Fit(True)
    assert not fit("rn_plus2_90d", asked_amount=3).run
    assert fit("rn_minus1_90d", asked_amount=-1).run
    assert not fit("ops_sterile_plus1_90d", asked_amount=2).run


def test_operations_percent_changes_and_minutes():
    assert fit("ops_cancel_half_90d", asked_amount=-50) == designer.Fit(True)
    near = fit("ops_cancel_half_90d", asked_amount=-45)
    assert near.run and "cut by 45%" in near.note and "cut by 50%" in near.note
    assert not fit("ops_cancel_half_90d", asked_amount=-25).run
    assert fit("ops_cancel_zero_90d", asked_amount=-100).run
    assert fit("ops_turnover_minus5_90d", asked_amount=-5) == designer.Fit(True)
    slower = fit("ops_turnover_minus5_90d", asked_amount=5)
    assert not slower.run and "5 min slower turnover" in slower.note


def test_route_keeps_a_negative_amount(monkeypatch):
    use_answer(monkeypatch, experiment_id="cut_rn_10pct_90d", asked_amount=-10)
    route = designer.route("cut nurses by 10%", presets_for_mode("live"))
    assert route.experiment_id == "cut_rn_10pct_90d" and route.asked_amount == -10


def test_camera_mismatch_is_called_out():
    note = fit("fire_sarah", cameras_on=True, cameras="off").note
    assert "cameras off" in note and "switch is ON" in note
    assert fit("fire_sarah", cameras_on=False, cameras="off").note == ""


def test_offered_preset_comes_first_and_nothing_runs(monkeypatch):
    use_answer(
        monkeypatch,
        experiment_id="fire_sarah",
        asked_horizon_days=120,
        suggestions=["vending_machine"],
    )
    res = ask(question="impact of losing Sarah over 4 months?")
    assert not res.matched and res.packet is None and res.router == "claude"
    assert [s.experiment_id for s in res.suggestions] == ["fire_sarah", "vending_machine"]
    assert "has not been run" in res.message


def test_ran_answer_carries_the_camera_note(monkeypatch):
    use_answer(monkeypatch, experiment_id="fire_sarah", cameras="off")
    res = ask(question="without cameras, what if Sarah leaves?", include_cv_telemetry=True)
    assert res.matched and res.packet.audit_receipt.include_cv_telemetry is True
    assert "cameras off" in res.message


def test_a_model_with_server_side_fallback_gets_it(monkeypatch):
    monkeypatch.setenv("ASK_MODEL", "claude-opus-5-5")
    fake = use_answer(monkeypatch, experiment_id="vending_machine")
    designer.route("vending machine in the lobby?", presets_for_mode("live"))
    (call,) = fake.calls
    assert call["model"] == "claude-opus-5-5"
    assert call["fallbacks"] == "default"
    assert call["betas"] == ["server-side-fallback-2026-07-01"]
