"""The preset experiments the chat can run.

Still hard-coded, as agreed at kickoff: Claude only picks one of these, it never invents an
experiment. Each preset is one of the five base scenarios with overrides the live engine reads
(`engine/translators.py`). The five originals keep their ids and questions. Every other preset
changes a number the mock fixtures ignore, so variants run only with `SIM_MODE=live`.
"""

import json
from functools import cache
from pathlib import Path

from contracts.schemas import ExperimentPreset, ScenarioId

SCENARIOS_PATH = Path(__file__).resolve().parents[1] / "contracts" / "scenarios.json"

# horizon_days -> how the period reads in a question
SPANS: dict[int, str] = {
    30: "next month",
    60: "next two months",
    90: "next three months",
    180: "next six months",
    365: "next year",
    540: "next 18 months",
}
SHORT_SPANS: dict[int, str] = {
    30: "1 mo",
    60: "2 mo",
    90: "3 mo",
    180: "6 mo",
    365: "12 mo",
    540: "18 mo",
}

_TITLES: dict[ScenarioId, str] = {
    "or3_bottleneck": "Why is OR-3 running late?",
    "fire_sarah": "Impact of losing Sarah Chen",
    "add_staff_10pct": "+10% OR nursing staff",
    "cv_supply_savings": "Cameras tune supply orders (18 mo)",
    "vending_machine": "Lobby vending machine",
}


def _base_presets() -> list[ExperimentPreset]:
    rows = json.loads(SCENARIOS_PATH.read_text(encoding="utf-8"))
    return [
        ExperimentPreset(
            experiment_id=row["scenario_id"],
            scenario_id=row["scenario_id"],
            title=_TITLES[row["scenario_id"]],
            question=row["question"],
            horizon_days=row["horizon_days"],
            overrides=row["overrides"],
        )
        for row in rows
    ]


def _variants() -> list[ExperimentPreset]:
    out: list[ExperimentPreset] = []

    def add(eid, scenario, title, question, days, overrides):
        out.append(
            ExperimentPreset(
                experiment_id=eid,
                scenario_id=scenario,
                title=title,
                question=question,
                horizon_days=days,
                overrides=overrides,
                live_only=True,
            )
        )

    for par in (3, 4, 5, 6):
        for days in (30, 90, 180):
            add(
                f"or3_par{par}_{days}d",
                "or3_bottleneck",
                f"OR-3 tray par level {par} ({SHORT_SPANS[days]})",
                f"If we raise the OR-3 SKU-007 arthroscopy tray par level to {par} with "
                f"auto-reorder, what happens to afternoon Orthopedic delays, on-time starts and "
                f"overtime over the {SPANS[days]}?",
                days,
                {"or3_sku007_par_level": par, "auto_reorder_trigger": True},
            )

    for days in (30, 60, 90, 180, 365, 540):
        add(
            f"fire_sarah_{days}d",
            "fire_sarah",
            f"Losing Sarah Chen ({SHORT_SPANS[days]})",
            f"If Sarah Chen (EMP-014) leaves, what is the operational and financial impact over "
            f"the {SPANS[days]}?",
            days,
            {"remove_employee_id": "EMP-014", "rn_circulator_delta": -1},
        )

    for pct in (5, 10, 15, 20, 25, 30):
        for days in (90, 180, 365):
            add(
                f"add_rn_{pct}pct_{days}d",
                "add_staff_10pct",
                f"+{pct}% OR nurses ({SHORT_SPANS[days]})",
                f"What happens if we increase OR nursing staff by {pct}% over the {SPANS[days]}, "
                f"and how does that compare with hiring 1 sterile processing tech?",
                days,
                {"rn_circulator_pct_delta": pct / 100, "compare_sterile_tech_plus_1": True},
            )

    for pct in (2, 3, 5, 8, 10):
        for days in (180, 365, 540):
            add(
                f"cv_waste_{pct}pct_{days}d",
                "cv_supply_savings",
                f"Camera preference cards, {pct}% waste target ({SHORT_SPANS[days]})",
                f"What happens over the {SPANS[days]} if OR camera telemetry automatically adjusts "
                f"surgical preference cards and reorder levels, targeting a {pct}% "
                f"opened-but-unused rate?",
                days,
                {"cv_auto_preference_cards": True, "target_waste_rate": pct / 100},
            )

    for days in (30, 90, 180, 365):
        add(
            f"vending_{days}d",
            "vending_machine",
            f"Lobby vending machine ({SHORT_SPANS[days]})",
            f"How would clinic revenue and risk change over the {SPANS[days]} if we sold surgical "
            f"parts to patients from a lobby vending machine?",
            days,
            {"vending_machine_mode": True, "sterility_breach_prob": 0.84},
        )
    return out


def _same_run(a: ExperimentPreset, b: ExperimentPreset) -> bool:
    def key(p: ExperimentPreset) -> tuple:
        return p.scenario_id, p.horizon_days, p.overrides

    return key(a) == key(b)


@cache
def all_presets() -> tuple[ExperimentPreset, ...]:
    """Base presets first, then every variant that is not a re-run of a base preset."""
    bases = _base_presets()
    variants = [v for v in _variants() if not any(_same_run(v, b) for b in bases)]
    return tuple(bases + variants)


def presets_for_mode(mode: str) -> list[ExperimentPreset]:
    """Mock fixtures ignore overrides and horizon, so mock mode offers only the base presets."""
    return [p for p in all_presets() if mode == "live" or not p.live_only]


def find_preset(experiment_id: str, mode: str) -> ExperimentPreset | None:
    return next((p for p in presets_for_mode(mode) if p.experiment_id == experiment_id), None)
