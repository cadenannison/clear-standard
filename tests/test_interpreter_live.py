"""Live-mode narration, driven by hand-built results so it runs without the Rust engine."""

import hashlib
import json
from pathlib import Path

import pytest

from contracts.schemas import (
    BottleneckFinding,
    EvidencePacket,
    ExperimentSpec,
    MetricBand,
    SimulationResult,
    TwinBaseline,
)
from engine.adapter import run_simulation
from orchestrator.interpreter import build_evidence_packet

ROOT = Path(__file__).resolve().parents[1]
SCENARIOS = json.loads((ROOT / "contracts" / "scenarios.json").read_text(encoding="utf-8"))

# metric key -> (unit, today, changed), rounded from a seed-42 live run.
SARAH_OFF = {
    "quarterly_cases": ("cases", 561.15, 561.15),
    "quarterly_revenue_usd": ("usd", 3_459_598, 3_459_598),
    "rn_payroll_usd": ("usd", 204_311, 173_660),
    "net_quarterly_impact_usd": ("usd", 0, 30_428),
}
OR3_OFF = {
    "avg_delay_min": ("min", 11.5, 11.5),
    "sku007_stockout_rate_pct": ("pct", 37.74, 0.0),
    "on_time_start_pct": ("pct", 37.64, 37.64),
    "overtime_cost_usd": ("usd", 58_965, 58_965),
}
STAFF_OFF = {
    "cases_per_day": ("cases/day", 8.91, 8.91),
    "net_margin_impact_usd": ("usd", 0, -19_278),
}
VENDING_OFF = {
    "quarterly_revenue_usd": ("usd", 3_456_552, 718_451),
    "regulatory_shutdown_prob_pct": ("pct", 0.2, 99.46),
    "malpractice_exposure_usd": ("usd", 258_425, 19_624_584),
}
LIVE = {
    ("or3_bottleneck", True): {
        "avg_delay_min": ("min", 11.77, 5.14),
        "supply_run_min": ("min", 13.83, 0.0),
        "sku007_stockout_rate_pct": ("pct", 37.74, 0.0),
        "on_time_start_pct": ("pct", 50.23, 72.98),
        "overtime_cost_usd": ("usd", 88_701, 61_883),
    },
    ("or3_bottleneck", False): OR3_OFF,
    ("fire_sarah", True): SARAH_OFF
    | {
        "turnover_min": ("min", 24.08, 28.83),
        "net_quarterly_impact_usd": ("usd", 0, -145_398),
    },
    ("fire_sarah", False): SARAH_OFF,
    ("add_staff_10pct", True): STAFF_OFF
    | {
        "instrument_wait_min": ("min", 10.6, 10.6),
        "sterile_alt_cases_per_day": ("cases/day", 8.91, 8.91),
        "sterile_alt_instrument_wait_min": ("min", 10.6, 7.45),
        "sterile_alt_net_margin_impact_usd": ("usd", 0, 68_158),
    },
    ("add_staff_10pct", False): STAFF_OFF,
    ("cv_supply_savings", True): {
        "supply_waste_cost_usd": ("usd", 373_464, 100_195),
        "opened_unused_rate_pct": ("pct", 22.11, 5.93),
        "net_savings_usd": ("usd", 0, 273_269),
    },
    ("cv_supply_savings", False): {
        "supply_waste_cost_usd": ("usd", 93_506, 93_506),
        "net_savings_usd": ("usd", 0, 0),
    },
    ("vending_machine", True): VENDING_OFF | {"sterility_breach_prob_pct": ("pct", 0.0, 84.38)},
    ("vending_machine", False): VENDING_OFF,
}

# SHA-256 of each mock packet as produced by main before live narratives were added.
MOCK_DIGESTS = {
    "or3_bottleneck.on": "be9d2ac9053fc64b4d3f86ee9e04a1776a942390af00e0cf5f71c3b9d063a682",
    "or3_bottleneck.off": "1595acffea686ba06b8e932ea0669f4e81750524b3c1e7019efa6254129cec0c",
    "fire_sarah.on": "f058c5d376f72ea6af7e16230f02aca6cdcf8b211118cdb2119e2194ab42b9a1",
    "fire_sarah.off": "b29104d6d52e7d760afc379dd54f29a9a9e999418d95e4b3e0984db966b74844",
    "add_staff_10pct.on": "310a3acea38642dbc3f39075b8c139bd02fcca44232d7337b10b6bf5a92424af",
    "add_staff_10pct.off": "c89a2e2540aff6f67efbf3f80ea8a6aa0f508ff7e222fc96ea8f42dc71b3f47c",
    "cv_supply_savings.on": "043f1344374d1532ab42adc5f942a257545e228b6611f08d91edf70717145617",
    "cv_supply_savings.off": "b8458ac52146f539e02c73f58574bf9d205b35a87a9af647063c6a098ad2f235",
    "vending_machine.on": "91a5be5d845aa52ade405f247c96dc40a4f7efa5b1e3138ece532e879cafa5dc",
    "vending_machine.off": "098ad1ec682ee82da4c4af25cea48401d15cc193ace1b6c72edb0576198f0f55",
}

CAMERA_ONLY_PHRASES = [
    "cameras show",
    "cameras see",
    "cameras time",
    "supply run",
    "staff leave",
    "missing arthroscopy",
    "missing tray",
    "float assist",
    "65%",
    "instrument wait",
    "sterile",
    "opened-but-unused",
    "sterility breach",
]


def band(value: float, unit: str) -> MetricBand:
    low, high = sorted((value * 0.9, value * 1.1))
    return MetricBand(mean=value, p10=low, p50=value, p90=high, unit=unit)


def result(scenario_id: str, cv: bool, metrics: dict, **changes) -> SimulationResult:
    findings = [BottleneckFinding(source_system="EHR", entity="X", impact_score=0.5, summary="s.")]
    if cv:
        findings.append(
            BottleneckFinding(source_system="CV_SENSOR", entity="Y", impact_score=0.9, summary="c.")
        )
    fields = {
        "scenario_id": scenario_id,
        "engine_mode": "live",
        "include_cv_telemetry": cv,
        "iterations": 10_000,
        "horizon_days": 540 if scenario_id == "cv_supply_savings" else 90,
        "seed": 42,
        "runtime_ms": 1,
        "baseline_metrics": {k: band(base, unit) for k, (unit, base, _) in metrics.items()},
        "scenario_metrics": {k: band(new, unit) for k, (unit, _, new) in metrics.items()},
        "top_bottlenecks": findings,
        "raw_notes": ["Intervention: raise the OR-3 SKU-007 par level to 4."],
    }
    return SimulationResult(**(fields | changes))


def packet(scenario_id: str, cv: bool, **overrides) -> EvidencePacket:
    """The live packet, with `overrides` mapping a metric key to its (today, changed) values."""
    metrics = dict(LIVE[(scenario_id, cv)])
    for key, (base, new) in overrides.items():
        metrics[key] = (metrics[key][0], base, new)
    return build_evidence_packet("q", result(scenario_id, cv, metrics))


def text(p: EvidencePacket) -> str:
    return f"{p.headline} {p.plain_language_summary} {p.recommendation}"


@pytest.mark.parametrize(("scenario_id", "cv"), list(LIVE))
def test_every_live_packet_is_narrated_and_charted(scenario_id, cv):
    p = packet(scenario_id, cv)
    assert "Largest bottleneck" not in p.plain_language_summary
    assert not p.recommendation.startswith("Investigate")
    for card in p.delta_cards:
        assert f"{card.baseline_value} to {card.baseline_value}" not in text(p)
    assert "auto-reorder" not in text(p).lower()
    assert "561.15" not in p.model_dump_json()
    assert [point.bucket for point in p.chart_series] == ["p10", "p50", "p90"]
    if all(point.baseline_pct == point.scenario_pct for point in p.chart_series):
        assert "chart does not move" in p.plain_language_summary or "holds at" in text(p)


@pytest.mark.parametrize("scenario_id", [s["scenario_id"] for s in SCENARIOS])
def test_camera_off_packets_make_no_camera_only_claim(scenario_id):
    metrics = LIVE[(scenario_id, False)]
    leaked = result(scenario_id, False, metrics)
    leaked.top_bottlenecks.append(
        BottleneckFinding(source_system="CV_SENSOR", entity="Y", impact_score=1, summary="c.")
    )
    p = build_evidence_packet("q", leaked)
    assert all(b.source_system != "CV_SENSOR" for b in p.top_bottlenecks)
    shown = " ".join([text(p), p.chart_title, *(c.label for c in p.delta_cards)]).lower()
    assert not [phrase for phrase in CAMERA_ONLY_PHRASES if phrase in shown]


def test_or3_live_narratives():
    on, off = packet("or3_bottleneck", True), packet("or3_bottleneck", False)
    assert "missing arthroscopy tray drives" in on.headline
    assert "11.8 min to 5.1 min" in on.headline
    assert on.recommendation == "Raise the OR-3 SKU-007 Arthroscopy Tray par level to 4."
    assert "cannot link them" in off.headline
    assert "is not modelled" in off.plain_language_summary
    assert "not evidence that a higher par level would not help" in off.plain_language_summary
    assert "inventory arithmetic" in off.plain_language_summary
    assert "Enable OR camera telemetry" in off.recommendation
    for p in (on, off):
        assert "OR-minute pricing is assumed" in p.plain_language_summary


def test_fire_sarah_live_narratives():
    on, off = packet("fire_sarah", True), packet("fire_sarah", False)
    assert on.headline.startswith("Net quarterly impact")
    assert "-$145.4K" in on.headline and "outweighs the payroll saved" in on.headline
    assert on.chart_title.startswith("Room turnover")
    assert "$30.4K looks like a gain" in off.headline
    assert "Warning: float coverage is invisible" in off.plain_language_summary
    assert off.chart_title.startswith("RN payroll")
    for p in (on, off):
        assert "case volume holds at 561 cases" in p.plain_language_summary
        assert "OR-minute pricing is assumed" in p.plain_language_summary


def test_add_staff_live_narratives():
    on, off = packet("add_staff_10pct", True), packet("add_staff_10pct", False)
    assert on.headline.startswith("Net margin")
    assert "lose $19.3K" in on.headline and "gains $68.2K" in on.headline
    assert "instrument wait falls from 10.6 min to 7.5 min" in on.plain_language_summary
    assert on.recommendation == "Hire 1 sterile processing tech instead of adding 10% more RNs."
    assert on.chart_title.startswith("Instrument wait (+1 sterile tech)")
    assert "-$19.3K" in off.headline and "unchanged at 8.91" in off.headline
    assert "chart does not move" in off.plain_language_summary
    assert off.chart_title.startswith("Cases per day")
    for p in (on, off):
        assert "OR-minute pricing is assumed" in p.plain_language_summary
        assert "rises" not in p.plain_language_summary


def test_supply_and_vending_live_narratives():
    on, off = packet("cv_supply_savings", True), packet("cv_supply_savings", False)
    assert on.headline.startswith("Net savings of $273.3K over 18 months")
    assert "in-room waste is not observed" in off.headline
    assert "cannot be measured" in off.headline and "$0" not in text(off)
    assert "In-room waste is not observed" in off.plain_language_summary
    assert "rush-order cost" in off.plain_language_summary
    assert off.chart_title.startswith("ERP rush-order cost")
    assert off.delta_cards[0].label == "ERP rush-order cost (18 months)"
    for cv in (True, False):
        vending = packet("vending_machine", cv)
        assert vending.headline.startswith("Please don't")
        assert "10,000 simulated timelines" in vending.plain_language_summary
        assert "9,946 runs. Please don't." in vending.plain_language_summary
        assert "rates are invented" in vending.plain_language_summary


def test_flipped_signs_flip_the_words():
    sarah = packet(
        "fire_sarah", True, net_quarterly_impact_usd=(0, 12_000), turnover_min=(28.0, 24.0)
    )
    assert "gains money" in sarah.headline and "outweighs" not in sarah.headline
    assert "turnover falls" in sarah.plain_language_summary

    loss = packet("fire_sarah", False, net_quarterly_impact_usd=(0, -5_000))
    assert "looks like a loss" in loss.headline

    staff = packet(
        "add_staff_10pct",
        True,
        net_margin_impact_usd=(0, 50_000),
        sterile_alt_net_margin_impact_usd=(0, -1_000),
    )
    assert "gain $50.0K" in staff.headline and "loses $1.0K" in staff.headline
    assert staff.recommendation.startswith("Adding RNs")

    delay = packet("or3_bottleneck", True, avg_delay_min=(5.0, 9.0))
    assert "does not cut OR-3 delay" in delay.headline and "rises" in delay.headline

    supply = packet("cv_supply_savings", True, net_savings_usd=(0, -2_000))
    assert "add cost" in supply.headline and supply.recommendation.startswith("Do not")

    vending = packet(
        "vending_machine",
        True,
        quarterly_revenue_usd=(1_000, 2_000),
        regulatory_shutdown_prob_pct=(5.0, 1.0),
        malpractice_exposure_usd=(100, 100),
    )
    assert "rises" in vending.headline and "Please don't" not in text(vending)


def banded(scenario_id: str, key: str, mean: float, p10: float, p90: float) -> EvidencePacket:
    res = result(scenario_id, True, LIVE[(scenario_id, True)])
    res.scenario_metrics[key] = MetricBand(mean=mean, p10=p10, p50=mean, p90=p90, unit="usd")
    return build_evidence_packet("q", res)


def test_immaterial_or_unsettled_gains_do_not_recommend_action():
    tiny = packet("cv_supply_savings", True, net_savings_usd=(0, 3))
    assert "too small" in tiny.recommendation and "Pilot" not in tiny.recommendation
    wide = banded("cv_supply_savings", "net_savings_usd", 50_000, -40_000, 90_000)
    assert wide.recommendation.startswith("Do not roll out yet")

    key = "sterile_alt_net_margin_impact_usd"
    small = banded("add_staff_10pct", key, 50, -40_000, 40_000)
    assert small.recommendation.startswith("Add neither")
    unsure = banded("add_staff_10pct", key, 30_000, -40_000, 90_000)
    assert unsure.recommendation.startswith("Do not hire yet")
    assert "sign is not settled" in unsure.plain_language_summary
    nurses = banded("add_staff_10pct", "net_margin_impact_usd", 90_000, -5_000, 150_000)
    assert nurses.recommendation.startswith("Do not add RNs yet")


def test_nonzero_back_office_savings_are_reported_truthfully():
    p = packet("cv_supply_savings", False, net_savings_usd=(0, 2_000))
    assert "reports $2.0K" in p.headline and "in-room waste is not observed" in p.headline
    assert "cannot be measured" not in text(p)


@pytest.mark.parametrize(
    ("after", "shown", "delta"),
    [(560.6, "561 cases", "no change"), (559.6, "560 cases", "-1 cases (-0.2%)")],
)
def test_live_case_delta_agrees_with_printed_values(after, shown, delta):
    p = packet("fire_sarah", True, quarterly_cases=(561.15, after))
    card = next(c for c in p.delta_cards if c.label == "Cases per quarter")
    assert (card.scenario_value, card.delta_display) == (shown, delta)


def test_values_that_print_the_same_read_as_no_change_everywhere():
    p = packet("or3_bottleneck", True, overtime_cost_usd=(58_965, 58_990))
    card = next(c for c in p.delta_cards if c.label.startswith("Overtime"))
    assert (card.delta_display, card.sentiment) == ("no change", "neutral")
    assert "overtime cost holds at $59.0K" in p.plain_language_summary


@pytest.mark.parametrize(
    ("after", "headline"),
    [
        (11.4, "barely changes OR-3 delay: it edges down"),
        (11.77, "does not change OR-3 delay: it holds at"),
        (12.0, "does not cut OR-3 delay: it edges up"),
    ],
)
def test_or3_headline_does_not_contradict_itself(after, headline):
    assert headline in packet("or3_bottleneck", True, avg_delay_min=(11.77, after)).headline


def test_non_turnover_loss_headline_agrees_in_number():
    p = packet("fire_sarah", True, turnover_min=(24.0, 24.0))
    assert "backfill and room time outweigh the payroll saved" in p.headline


def test_vending_headline_names_the_actual_harm():
    flat = {"quarterly_revenue_usd": (1_000, 1_000)}
    exposure = packet("vending_machine", True, regulatory_shutdown_prob_pct=(1, 1), **flat)
    assert exposure.headline.startswith("Please don't: malpractice exposure rises")
    shutdown = packet("vending_machine", True, **flat)
    assert shutdown.headline.startswith("Please don't: regulatory shutdown probability rises")


@pytest.mark.parametrize("cv", [True, False])
def test_live_period_labels_follow_the_horizon(cv):
    metrics = LIVE[("cv_supply_savings", cv)]
    p = build_evidence_packet("q", result("cv_supply_savings", cv, metrics, horizon_days=180))
    assert all("18 months" not in card.label for card in p.delta_cards)
    assert "(6 months)" in p.chart_title and "18 months" not in text(p)


def test_case_changes_are_reported_only_when_present():
    assert "case volume falls" not in text(packet("fire_sarah", True))
    moved = packet("fire_sarah", True, quarterly_cases=(561.15, 500.4))
    assert "case volume falls from 561 cases to 500 cases" in moved.plain_language_summary


@pytest.mark.parametrize(("scenario_id", "cv"), list(LIVE))
def test_missing_metrics_fall_back_safely(scenario_id, cv):
    metrics = dict(list(LIVE[(scenario_id, cv)].items())[:1])
    for subset in (metrics, {}):
        p = build_evidence_packet("q", result(scenario_id, cv, subset, top_bottlenecks=[]))
        assert p.headline and not p.recommendation.startswith("Investigate")
        for card in p.delta_cards:
            assert f"{card.baseline_value} to {card.baseline_value}" not in text(p)


def test_mock_packets_are_unchanged(monkeypatch):
    monkeypatch.setenv("SIM_MODE", "mock")
    digests = {}
    for scenario in SCENARIOS:
        for cv in (True, False):
            spec = ExperimentSpec(
                scenario_id=scenario["scenario_id"],
                question=scenario["question"],
                include_cv_telemetry=cv,
                horizon_days=scenario["horizon_days"],
                overrides=scenario["overrides"],
            )
            baseline = TwinBaseline(distributions={}, probabilities={}, resources={}, economics={})
            p = build_evidence_packet(spec.question, run_simulation(baseline, spec))
            body = json.dumps(p.model_dump(mode="json"), sort_keys=True)
            key = f"{spec.scenario_id}.{'on' if cv else 'off'}"
            digests[key] = hashlib.sha256(body.encode()).hexdigest()
    assert digests == MOCK_DIGESTS
