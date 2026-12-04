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
    "operations": "Clinic operations what-if",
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
        for days in (30, 90, 180, 365):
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
    for days in (30, 90, 180):
        add(
            f"or3_par1_{days}d",
            "or3_bottleneck",
            f"Cut OR-3 tray par level to 1 ({SHORT_SPANS[days]})",
            f"If we cut the OR-3 SKU-007 arthroscopy tray par level from 2 to 1 to hold less "
            f"inventory, what happens to afternoon Orthopedic delays, on-time starts and overtime "
            f"over the {SPANS[days]}?",
            days,
            {"or3_sku007_par_level": 1, "auto_reorder_trigger": True},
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
    sarah = {
        "replace": (
            "Replace Sarah Chen with a new RN",
            "If Sarah Chen (EMP-014) leaves and we hire a new RN to replace her, what is the "
            "operational and financial impact over the {span}?",
        ),
        "half_shifts": (
            "Sarah Chen goes part-time",
            "If Sarah Chen (EMP-014) goes part-time and works half her current shifts, what is "
            "the operational and financial impact over the {span}?",
        ),
        "all_shifts": (
            "Sarah Chen on every shift",
            "If Sarah Chen (EMP-014) works every operating day instead of about 60% of them, "
            "what is the operational and financial impact over the {span}?",
        ),
    }
    for change, (title, question) in sarah.items():
        for days in (90, 365):
            add(
                f"sarah_{change}_{days}d",
                "fire_sarah",
                f"{title} ({SHORT_SPANS[days]})",
                question.format(span=SPANS[days]),
                days,
                {"remove_employee_id": "EMP-014", "key_employee_change": change},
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
    for pct in (5, 10, 15, 20):
        for days in (90, 365):
            add(
                f"cut_rn_{pct}pct_{days}d",
                "add_staff_10pct",
                f"-{pct}% OR nurses ({SHORT_SPANS[days]})",
                f"What happens if we cut OR nursing staff by {pct}% over the {SPANS[days]}?",
                days,
                {"rn_circulator_pct_delta": -pct / 100, "compare_sterile_tech_plus_1": False},
            )
    for count in (1, 2, 3, -1, -2):
        for days in (90, 365):
            noun = "nurse" if abs(count) == 1 else "nurses"
            if count > 0:
                title = f"Hire {count} OR {noun}"
                question = (
                    f"What happens if we hire {count} more RN circulating {noun} (we have 12) "
                    f"over the {SPANS[days]}, and how does that compare with hiring 1 sterile "
                    f"processing tech?"
                )
            else:
                title = f"Lose {-count} OR {noun}"
                question = (
                    f"What happens if we lose {-count} RN circulating {noun} (not Sarah Chen; "
                    f"we have 12) and do not replace them over the {SPANS[days]}?"
                )
            add(
                f"rn_{'plus' if count > 0 else 'minus'}{abs(count)}_{days}d",
                "add_staff_10pct",
                f"{title} ({SHORT_SPANS[days]})",
                question,
                days,
                {"rn_circulator_count_delta": count, "compare_sterile_tech_plus_1": count > 0},
            )

    for pct in (2, 5, 10):
        add(
            f"cv_waste_{pct}pct_90d",
            "cv_supply_savings",
            f"Camera preference cards, {pct}% waste target ({SHORT_SPANS[90]})",
            f"What happens over the {SPANS[90]} if OR camera telemetry automatically adjusts "
            f"surgical preference cards and reorder levels, targeting a {pct}% opened-but-unused "
            f"rate?",
            90,
            {"cv_auto_preference_cards": True, "target_waste_rate": pct / 100},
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

    for slug, title, question, overrides in _OPERATIONS:
        for days in (90, 365):
            add(
                f"ops_{slug}_{days}d",
                "operations",
                f"{title} ({SHORT_SPANS[days]})",
                question.format(span=SPANS[days]),
                days,
                overrides,
            )
    return out


# (id slug, title, question with {span}, overrides): one operations lever each.
_OPERATIONS: list[tuple[str, str, str, dict]] = [
    (
        "cancel_half",
        "Halve same-day cancellations",
        "What happens to cases, revenue and overtime over the {span} if we cut same-day case "
        "cancellations in half?",
        {"cancel_rate_scale": 0.5},
    ),
    (
        "cancel_quarter",
        "Cut same-day cancellations 25%",
        "What happens to cases, revenue and overtime over the {span} if we cut same-day case "
        "cancellations by 25%?",
        {"cancel_rate_scale": 0.75},
    ),
    (
        "cancel_zero",
        "Eliminate same-day cancellations",
        "What happens to cases, revenue and overtime over the {span} if no booked case is ever "
        "cancelled on the day?",
        {"cancel_rate_scale": 0.0},
    ),
    (
        "cancel_up_half",
        "Same-day cancellations rise 50%",
        "What happens to cases, revenue and overtime over the {span} if same-day case "
        "cancellations rise by 50%?",
        {"cancel_rate_scale": 1.5},
    ),
    (
        "volume_plus1",
        "Book 1 more case a day",
        "What happens to cases, revenue, delays and overtime over the {span} if we book one more "
        "surgical case per day across the ORs?",
        {"daily_cases_delta": 1},
    ),
    (
        "volume_plus2",
        "Book 2 more cases a day",
        "What happens to cases, revenue, delays and overtime over the {span} if we book two more "
        "surgical cases per day across the ORs?",
        {"daily_cases_delta": 2},
    ),
    (
        "volume_minus1",
        "Book 1 fewer case a day",
        "What happens to cases, revenue, delays and overtime over the {span} if we book one "
        "fewer surgical case per day?",
        {"daily_cases_delta": -1},
    ),
    (
        "turnover_minus5",
        "Turnover 5 min faster",
        "What happens to overtime, cases and margin over the {span} if room turnover between "
        "cases gets 5 minutes faster?",
        {"turnover_delta_min": -5},
    ),
    (
        "turnover_minus10",
        "Turnover 10 min faster",
        "What happens to overtime, cases and margin over the {span} if room turnover between "
        "cases gets 10 minutes faster?",
        {"turnover_delta_min": -10},
    ),
    (
        "turnover_plus5",
        "Turnover 5 min slower",
        "What happens to overtime, cases and margin over the {span} if room turnover between "
        "cases gets 5 minutes slower?",
        {"turnover_delta_min": 5},
    ),
    (
        "start_delay_half",
        "Halve case start lateness",
        "What happens to delays, overtime and margin over the {span} if cases start late half "
        "as much (patients, surgeons and equipment ready sooner)?",
        {"start_delay_scale": 0.5},
    ),
    (
        "start_on_time",
        "Every case starts on time",
        "What happens to delays, overtime and margin over the {span} if every case starts "
        "exactly on time, with no patient, surgeon or equipment lateness?",
        {"start_delay_scale": 0.0},
    ),
    *[
        (
            f"close_or{n}",
            f"Close OR-{n}",
            f"What happens to cases, revenue, delays and overtime over the {{span}} if we close "
            f"OR-{n} and do not rebook its cases elsewhere?",
            {"close_room": f"OR-{n}"},
        )
        for n in (1, 2, 3, 4)
    ],
    (
        "callouts_half",
        "Halve staff call-outs",
        "What happens to staffing costs and margin over the {span} if staff sick call-outs are "
        "cut in half?",
        {"callout_scale": 0.5},
    ),
    (
        "callouts_zero",
        "No staff call-outs",
        "What happens to staffing costs and margin over the {span} if no staff ever call out sick?",
        {"callout_scale": 0.0},
    ),
    (
        "sterile_plus1",
        "Hire 1 sterile processing tech",
        "What happens to instrument waits, cases and margin over the {span} if we hire one more "
        "sterile processing tech (we have 3)?",
        {"sterile_tech_delta": 1},
    ),
    (
        "sterile_plus2",
        "Hire 2 sterile processing techs",
        "What happens to instrument waits, cases and margin over the {span} if we hire two more "
        "sterile processing techs (we have 3)?",
        {"sterile_tech_delta": 2},
    ),
    (
        "sterile_minus1",
        "Lose 1 sterile processing tech",
        "What happens to instrument waits, cases and margin over the {span} if we lose one "
        "sterile processing tech (we have 3)?",
        {"sterile_tech_delta": -1},
    ),
]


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
