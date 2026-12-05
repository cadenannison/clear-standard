"""Translate a calibrated `TwinBaseline` and an `ExperimentSpec` into an engine experiment.

DEMO SHORTCUT: these translators are hardcoded. The booking template, the six scenarios, the
metric formulas and the tuning constants below are written by hand for this demo clinic. A
production twin would derive them from the source systems and from an experiment designer;
nothing here generalises to another clinic or another question without editing this file.

Camera rule: with `include_cv_telemetry=False` an arm is built only from back-office data.
Every mechanism that only cameras can see (who speeds up turnover, mid-case supply runs,
instrument waits, opened-but-unused supplies) is left out, and the outcome it would explain is
replayed from what the EHR recorded instead.
"""

from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Any

from contracts.schemas import BottleneckFinding, ExperimentSpec, TwinBaseline

# --- Booking template (EHR schedule) -------------------------------------------------------
# Hardcoded from the scheduling system: which services each room books, how long cases are
# booked for, and how the day splits into a morning and an afternoon block.

SERVICES = ["Orthopedics", "General", "Cardiology", "ENT", "Urology"]
# service -> ({booked minutes: weight}, spread of actual/booked duration)
BOOKING = {
    "Orthopedics": ({60: 96, 90: 26, 120: 71, 150: 9}, 0.20),
    "General": ({90: 49, 120: 80}, 0.10),
    "Cardiology": ({45: 17, 60: 24, 90: 23, 120: 17}, 0.10),
    "ENT": ({60: 72, 90: 8}, 0.10),
    "Urology": ({60: 65, 90: 23}, 0.09),
}
ROOM_MIX = {
    "OR-1": {"General": 0.6, "Urology": 0.3, "ENT": 0.1},
    "OR-2": {"Cardiology": 0.6, "General": 0.25, "Urology": 0.15},
    "OR-3": {"Orthopedics": 0.85, "General": 0.15},
    "OR-4": {"ENT": 0.45, "Urology": 0.25, "Orthopedics": 0.30},
}
ROOMS = list(ROOM_MIX)
DAILY_VOLUME_MIN = 5
DAILY_VOLUME_WEIGHTS = [6.0, 0.0, 4.0, 14.0, 10.0, 8.0, 12.0, 9.0]  # days booked 5..12 cases
BLOCK_START_OFFSETS_MIN = [0.0, 15.0, 30.0]
PM_BLOCK_START_MIN = 300.0  # 12:00, in minutes after the 07:00 opening
BUFFER_MIN = 40.0
OR3_PM_BUFFER_MIN = 30.0  # the OR-3 afternoon block is booked tighter
OR3_PM_ORTHO_BOOST = 0.7

FOCUS_ROOM = ROOMS.index("OR-3")
ORTHO = SERVICES.index("Orthopedics")
TRAY_PAR_LEVEL = 2  # SKU-007 par level in OR-3, from the inventory master
OPERATING_DAY_SHARE = 63 / 90  # operating days per calendar day in the calibration window
WINDOW_OPERATING_DAYS = 63
RN_SHIFT_HOURS = 29 / 3  # mean of the 8.5 h, 12 h and 8.5 h shift types
RN_ON_DUTY_SHARE = 0.5  # half the circulator pool is rostered on a given day
ON_TIME_THRESHOLD_MIN = 5.0

# --- Tuning constants (fitted by hand so the baseline arm reproduces the calibration) ------
TRAY_NEED_PROB = 0.90  # share of OR-3 Orthopedic cases that need the SKU-007 tray
TRAY_RESUME_MIN = 1.5  # re-setup once the tray arrives
STERILE_SETS_PER_CASE = 3  # instrument sets a finished case sends back
STERILE_REPROCESS_MIN = (40.0, 8.0)  # hands-on reprocessing time per set (mean, std)
STERILE_HANDOFF_MIN = 3.0  # tech time to hand a sterile set to a starting case
PLANNING_TURNOVER_MIN = (25.0, 5.0)  # planning standard used when cameras are off
# The EHR lateness of the focus cohort already contains knock-on from earlier cases. Replaying
# it in full on top of the modelled knock-on would count that part twice, so it is scaled.
REPLAYED_DELAY_SCALE = 0.77
PREFERENCE_CARD_LEARN_DAYS = 20.0
WASTE_COST_SPREAD = 0.8  # coefficient of variation of one wasteful case's cost
BACKFILL_MULTIPLIER = 1.5

# --- Vending machine (the joke scenario: every number here is invented) --------------------
VENDING_SALES_PER_DAY = 6.0
VENDING_PRICE_USD = 70.0
VENDING_DETECT_P_PER_BREACH = 0.016
VENDING_CLAIM_P_PER_BREACH = 0.2
CLAIM_USD = (1_500_000.0, 1_000_000.0)
BASELINE_CLAIM_P_PER_CASE = 0.0003
BASELINE_SHUTDOWN_P_PER_QUARTER = 0.002


class UncalibratedBaselineError(NotImplementedError):
    """The baseline lacks the calibrated keys these hardcoded translators read."""


def _ms(mean: float, std: float) -> dict:
    return {"mean": mean, "std": std}


@dataclass(frozen=True)
class Formula:
    """`offset + scale * sum(num) / sum(den)` over per-iteration totals; see engine/sim."""

    num: list[tuple[int, str, float]] = field(default_factory=list)
    den: list[tuple[int, str, float]] | None = None
    scale: float = 1.0
    offset: float = 0.0

    def to_json(self, key: str) -> dict:
        def terms(items):
            return [{"arm": a, "total": t, "weight": w} for a, t, w in items]

        body: dict[str, Any] = {"key": key, "num": terms(self.num), "scale": self.scale}
        if self.den is not None:
            body["den"] = terms(self.den)
        body["offset"] = self.offset
        return body


def total(arm: int, name: str, scale: float = 1.0) -> Formula:
    return Formula(num=[(arm, name, 1.0)], scale=scale)


def ratio(arm: int, num: str, den: str, scale: float = 1.0) -> Formula:
    return Formula(num=[(arm, num, 1.0)], den=[(arm, den, 1.0)], scale=scale)


def constant(value: float) -> Formula:
    return Formula(offset=value)


@dataclass(frozen=True)
class MetricDef:
    key: str
    unit: str
    scenario: Formula
    baseline: Formula | None = None  # None reads as zero, for "impact versus today" metrics


# One number per metric key (the mean across iterations), keyed "baseline.x" / "scenario.x".
Means = dict[str, float]


@dataclass(frozen=True)
class Experiment:
    arms: list[dict]
    metrics: list[MetricDef]
    days: int
    bottlenecks: Callable[[Means], list[BottleneckFinding]]
    notes: Callable[[Means], list[str]]


class _Reader:
    """Looks up calibrated values and names the missing key when one is absent."""

    def __init__(self, baseline: TwinBaseline):
        self.baseline = baseline

    def _get(self, section: str, key: str):
        values = getattr(self.baseline, section)
        if key not in values:
            raise UncalibratedBaselineError(
                f"Live engine needs the calibrated baseline: {section}[{key!r}] is missing. "
                "Run `make data-all` to build calibration_summary.json, or use SIM_MODE=mock "
                "(see engine/live_engine.py)."
            )
        return values[key]

    def dist(self, key: str) -> dict:
        param = self._get("distributions", key)
        return _ms(param.mean, param.std)

    def prob(self, key: str) -> float:
        return float(self._get("probabilities", key))

    def resource(self, key: str) -> int:
        return int(self._get("resources", key))

    def econ(self, key: str) -> float:
        return float(self._get("economics", key))

    def signal(self, name: str, key: str):
        signals = self._get("cv_hidden_signals", name)
        return signals[key]


def _base_arm(read: _Reader, cv: bool) -> dict:
    """The clinic as it runs today, as far as the chosen data sources can describe it."""
    services = []
    for name in SERVICES:
        booked, spread = BOOKING[name]
        booked_mean = sum(m * w for m, w in booked.items()) / sum(booked.values())
        actual_mean = read.dist(f"case_duration_min_{name.lower()}")["mean"]
        services.append(
            {
                "booked_min": [float(m) for m in booked],
                "booked_weights": [float(w) for w in booked.values()],
                "ratio": _ms(actual_mean / booked_mean, spread),
            }
        )
    rooms = []
    for name in ROOMS:
        focus = name == "OR-3"
        rooms.append(
            {
                "min_cases": 2 if focus else 1,
                "max_cases": 4 if focus else 3,
                "afternoon_heavy": focus,
                "service_weights": [ROOM_MIX[name].get(s, 0.0) for s in SERVICES],
                "am_buffer_min": BUFFER_MIN,
                "pm_buffer_min": OR3_PM_BUFFER_MIN if focus else BUFFER_MIN,
                "pm_service_boost": (
                    {"service": ORTHO, "prob": OR3_PM_ORTHO_BOOST} if focus else None
                ),
            }
        )

    shift_prob = read.prob("emp014_on_shift")
    planning = _ms(*PLANNING_TURNOVER_MIN)
    arm = {
        "name": "baseline",
        "services": services,
        "rooms": rooms,
        "volume_min": DAILY_VOLUME_MIN,
        "volume_weights": DAILY_VOLUME_WEIGHTS,
        "start_offsets": BLOCK_START_OFFSETS_MIN,
        "pm_block_start": PM_BLOCK_START_MIN,
        "cancel_p": read.prob("case_cancellation"),
        "own_delay": read.dist("non_or3_delay_min"),
        "on_time_threshold_min": ON_TIME_THRESHOLD_MIN,
        "reimbursement": read.dist("reimbursement_usd"),
        "turnover": {
            # Who shortens turnover is only visible on camera.
            "key_on_shift": read.dist("turnover_min_emp014_on") if cv else planning,
            "key_off_shift": read.dist("turnover_min_emp014_off") if cv else planning,
            "gap_min": 1.0,
        },
        "key_employee": {
            "shift_prob": shift_prob,
            "employed": True,
            "shift_cost_usd": read.econ("emp014_payroll_90d_usd")
            / (shift_prob * WINDOW_OPERATING_DAYS),
        },
        "staffing": {
            "on_duty": read.resource("rn_circulator_count") * RN_ON_DUTY_SHARE,
            "callout_p": read.prob("staff_callout"),
            "min_present": len(ROOMS),
            "shift_hours": RN_SHIFT_HOURS,
            "hourly_usd": read.econ("rn_circulator_mean_hourly_usd"),
            "backfill_multiplier": BACKFILL_MULTIPLIER,
        },
        "cohort": {
            "room": FOCUS_ROOM,
            "service": ORTHO,
            "pm_only": True,
            # Without cameras the cause of this cohort's lateness is unknown, so the lateness
            # the EHR recorded is replayed as it is.
            "observed_delay": None if cv else _scaled(read.dist("or3_pm_ortho_delay_min")),
        },
        "tray": {
            "room": FOCUS_ROOM,
            "service": ORTHO,
            "par": int(read.signal("or3_supply_bottleneck", "current_par_level"))
            if cv
            else TRAY_PAR_LEVEL,
            "need_prob": TRAY_NEED_PROB,
            "supply_run": read.dist("or3_tray_supply_run_min") if cv else _ms(0.0, 0.0),
            "resume_min": TRAY_RESUME_MIN,
            "delays_case": cv,
        },
        "sterile": (
            {
                "techs": read.resource("sterile_processing_tech_count"),
                "sets_per_case": STERILE_SETS_PER_CASE,
                "reprocess": _ms(*STERILE_REPROCESS_MIN),
                "handoff_min": STERILE_HANDOFF_MIN,
            }
            if cv
            else None
        ),
        "waste": None,
        "liability": None,
        "vending": None,
        "regulatory_hazard_per_day": 0.0,
    }
    return arm


def _scaled(dist: dict) -> dict:
    return _ms(dist["mean"] * REPLAYED_DELAY_SCALE, dist["std"] * REPLAYED_DELAY_SCALE)


def _variant(arm: dict, name: str, **changes) -> dict:
    """A copy of `arm` with one-level-deep changes, e.g. tray={"par": 4}."""
    copy = {k: (dict(v) if isinstance(v, dict) else v) for k, v in arm.items()}
    copy["name"] = name
    for key, change in changes.items():
        if isinstance(change, dict) and isinstance(copy.get(key), dict):
            copy[key].update(change)
        else:
            copy[key] = change
    return copy


# horizon_days -> (the whole span, the span as a repeated unit) for finding text
_SPANS = {
    30: ("the month", "months"),
    60: ("the two months", "two-month periods"),
    90: ("the quarter", "quarters"),
    180: ("the six months", "six-month periods"),
    365: ("the year", "years"),
    540: ("the 18 months", "18-month periods"),
}


def _span(spec: ExperimentSpec) -> tuple[str, str]:
    days = spec.horizon_days
    return _SPANS.get(days, (f"the {days} days", f"{days}-day periods"))


def _clamp(value: float) -> float:
    return round(min(max(value, 0.0), 1.0), 2)


def _or_time_cost(arm: int, per_minute: float) -> list[tuple[int, str, float]]:
    """Room minutes not spent operating, priced at the assumed cost of an OR minute."""
    return [
        (arm, name, per_minute) for name in ("delay_min", "turnover_min", "instrument_wait_min")
    ]


def _net_impact(arm: int, per_minute: float, offset: float = 0.0) -> Formula:
    """Today's running cost minus the arm's: payroll, backfill overtime and idle room time."""

    def cost(index: int, sign: float):
        terms = [(index, "rn_payroll_usd", 1.0), (index, "backfill_usd", 1.0)]
        return [(a, t, sign * w) for a, t, w in terms + _or_time_cost(index, per_minute)]

    return Formula(num=cost(0, 1.0) + cost(arm, -1.0), offset=offset)


def _pair(key: str, unit: str, build, arm: int = 1) -> MetricDef:
    """The same formula on today's arm and on the changed arm."""
    return MetricDef(key, unit, scenario=build(arm), baseline=build(0))


def _or3_bottleneck(read: _Reader, spec: ExperimentSpec, base: dict, cv: bool, days: int):
    par = int(spec.overrides.get("or3_sku007_par_level", 4))
    # "raise" or "lower", against the par level the inventory master records today
    change = "lower" if par < TRAY_PAR_LEVEL else "raise"
    arms = [base, _variant(base, f"{change}_par", tray={"par": par})]
    per_minute = read.econ("assumed_or_minute_cost_usd")
    metrics = [
        _pair("avg_delay_min", "min", lambda a: ratio(a, "cohort_delay_min", "cohort_cases")),
        _pair(
            "sku007_stockout_rate_pct",
            "pct",
            lambda a: ratio(a, "cohort_stockouts", "cohort_cases", 100.0),
        ),
        _pair(
            "on_time_start_pct", "pct", lambda a: ratio(a, "cohort_on_time", "cohort_cases", 100.0)
        ),
        _pair(
            "overtime_cost_usd", "usd", lambda a: total(a, "cohort_room_overrun_min", per_minute)
        ),
    ]
    if cv:
        metrics.insert(
            1,
            _pair(
                "supply_run_min", "min", lambda a: ratio(a, "supply_run_min", "supply_run_events")
            ),
        )

    def bottlenecks(m: Means) -> list[BottleneckFinding]:
        delay, fixed = m["baseline.avg_delay_min"], m["scenario.avg_delay_min"]
        stockout = m["baseline.sku007_stockout_rate_pct"]
        late = 100.0 - m["baseline.on_time_start_pct"]
        if not cv:
            return [
                _finding(
                    "EHR",
                    "OR-3 TURNOVER_DELAY",
                    late / 100,
                    f"{late:.0f}% of afternoon OR-3 Orthopedic cases start late, averaging "
                    f"{delay:.1f} min, with no recorded cause.",
                ),
                _finding(
                    "SUPPLY_CHAIN",
                    "SKU-007 end-of-day stockouts",
                    stockout / 100,
                    f"The ERP shows SKU-007 short on {stockout:.0f}% of those cases, but nothing "
                    f"links a stockout to a late start, so the effect of "
                    f"{'lowering' if change == 'lower' else 'raising'} the par level to {par} on "
                    f"delay is not modelled.",
                ),
            ]
        run = m["baseline.supply_run_min"]
        return [
            _finding(
                "CV_SENSOR",
                "OR-3 staff_exit_supply_run",
                (delay - fixed) / delay if delay else 0.0,
                f"Cameras see staff leave OR-3 for {run:.1f} min to fetch a missing tray; "
                + (
                    f"removing those runs cuts average delay from {delay:.1f} to {fixed:.1f} min."
                    if change == "raise"
                    else f"a par level of {par} moves average delay from {delay:.1f} to "
                    f"{fixed:.1f} min."
                ),
            ),
            _finding(
                "SUPPLY_CHAIN",
                "SKU-007 Arthroscopy Instrument Tray",
                stockout / 100,
                f"A par level of {base['tray']['par']} runs out on {stockout:.0f}% of afternoon "
                f"Orthopedic cases in OR-3.",
            ),
            _finding(
                "EHR",
                "TURNOVER_DELAY reason code",
                fixed / delay if delay else 0.0,
                f"About {fixed:.1f} min of delay remains once the tray is stocked: ordinary "
                "lateness and knock-on from earlier cases.",
            ),
        ]

    def notes(m: Means) -> list[str]:
        lines = [
            f"Intervention: {change} the OR-3 SKU-007 par level to {par}.",
            f"Overtime cost is OR-3 running past its booked finish, priced at ${per_minute:.0f} "
            "per OR minute (assumed).",
        ]
        if not cv:
            lines.append(
                "Back-office only: the stockout is counted but not connected to case starts."
            )
        return lines

    return Experiment(arms, metrics, days, bottlenecks, notes)


# key_employee_change -> what happens to the key employee, for finding text
_KEY_EMPLOYEE_CHANGES = {
    "leave": "Without her",
    "replace": "With a new RN in her place",
    "half_shifts": "With her on half her shifts",
    "all_shifts": "With her on every shift",
}
_KEY_EMPLOYEE_NOTES = {
    "replace": "Change modelled: a regular RN takes her slot on the days she worked. With cameras "
    "on, the new hire turns rooms over at the speed measured when she is off shift.",
    "half_shifts": "Change modelled: she works half the shifts she works today; a regular RN "
    "covers the rest.",
    "all_shifts": "Change modelled: she works every operating day, in place of a regular RN.",
}


def _key_employee_arm(base: dict, change: str) -> dict:
    """The key employee leaves, is replaced by a regular RN, or works more or fewer shifts.

    On days she does not work, a regular RN covers her slot (see engine/sim), so changing her
    shift share swaps her for a regular RN on those days.
    """
    key, staffing = base["key_employee"], base["staffing"]
    if change == "replace":
        # A regular RN fills her slot on the days she used to work.
        return _variant(
            base,
            "key_employee_replaced",
            key_employee={"employed": False},
            staffing={"on_duty": staffing["on_duty"] + key["shift_prob"]},
        )
    if change == "half_shifts":
        return _variant(
            base, "key_employee_half", key_employee={"shift_prob": key["shift_prob"] / 2}
        )
    if change == "all_shifts":
        return _variant(base, "key_employee_all", key_employee={"shift_prob": 1.0})
    if change != "leave":
        raise ValueError(f"Unknown key_employee_change {change!r}")
    return _variant(base, "key_employee_gone", key_employee={"employed": False})


def _fire_sarah(read: _Reader, spec: ExperimentSpec, base: dict, cv: bool, days: int):
    change = str(spec.overrides.get("key_employee_change", "leave"))
    arms = [base, _key_employee_arm(base, change)]
    who = _KEY_EMPLOYEE_CHANGES[change]
    per_minute = read.econ("assumed_or_minute_cost_usd")
    metrics = [
        _pair("quarterly_cases", "cases", lambda a: total(a, "completed")),
        _pair("quarterly_revenue_usd", "usd", lambda a: total(a, "revenue_usd")),
        _pair("rn_payroll_usd", "usd", lambda a: total(a, "rn_payroll_usd")),
        MetricDef("net_quarterly_impact_usd", "usd", scenario=_net_impact(1, per_minute)),
    ]
    if cv:
        metrics.insert(
            1, _pair("turnover_min", "min", lambda a: ratio(a, "turnover_min", "turnovers"))
        )
    nurses = read.resource("rn_circulator_count")

    def bottlenecks(m: Means) -> list[BottleneckFinding]:
        saved = m["baseline.rn_payroll_usd"] - m["scenario.rn_payroll_usd"]
        net = m["scenario.net_quarterly_impact_usd"]
        hr = _finding(
            "HR",
            "EMP-014 job record",
            1 / nurses,
            f"HR lists EMP-014 as 1 of {nurses} RN circulators with no special role.",
        )
        if not cv:
            return [
                hr,
                _finding(
                    "STAFFING",
                    "Backfill overtime",
                    (saved - net) / saved if saved > 0 else 0.0,
                    f"Payroll falls by ${saved:,.0f}; backfill on short-staffed days takes back "
                    f"${saved - net:,.0f}."
                    if change == "leave"
                    else f"{who}, RN payroll changes by ${-saved:,.0f} and backfill and room "
                    f"time by ${net - saved:,.0f}.",
                ),
            ]
        on, off = m["baseline.turnover_min"], m["scenario.turnover_min"]
        share = float(read.signal("key_employee", "float_assist_share"))
        return [
            _finding(
                "CV_SENSOR",
                "EMP-014 Sarah Chen",
                share,
                f"Cameras show she is the primary on {share:.0%} of cross-room float assists.",
            ),
            _finding(
                "STAFFING",
                "OR turnover",
                (saved - net) / (2 * saved - net) if saved - net > 0 and 2 * saved - net else 0.0,
                (
                    f"Without her, average turnover rises from {on:.1f} to {off:.1f} min, which "
                    f"costs ${saved - net:,.0f} in room time against ${saved:,.0f} of payroll "
                    f"saved."
                    if change == "leave"
                    else f"{who}, average turnover goes from {on:.1f} to {off:.1f} min and RN "
                    f"payroll changes by ${-saved:,.0f}, for a net ${net:,.0f}."
                ),
            ),
            hr,
        ]

    def notes(m: Means) -> list[str]:
        lines = [
            "Net impact = payroll saved, minus backfill overtime, minus added non-operating room "
            f"time priced at ${per_minute:.0f} per OR minute (assumed).",
            *([] if change == "leave" else [_KEY_EMPLOYEE_NOTES[change]]),
            "Booked case volume is the same in both arms: this model changes how long the day "
            "runs, not how many cases are booked.",
        ]
        if not cv:
            lines.append("Back-office only: turnover uses one planning standard for every nurse.")
        return lines

    return Experiment(arms, metrics, days, bottlenecks, notes)


def _rn_change(read: _Reader, overrides: dict) -> tuple[float, str]:
    """(relative change in RN circulators, "10% more nurses" / "2 fewer nurses")."""
    if "rn_circulator_count_delta" in overrides:
        count = int(overrides["rn_circulator_count_delta"])
        word = "more" if count > 0 else "fewer"
        noun = "nurse" if abs(count) == 1 else "nurses"
        return count / read.resource("rn_circulator_count"), f"{abs(count)} {word} {noun}"
    pct = float(overrides.get("rn_circulator_pct_delta", 0.1))
    return pct, f"{abs(pct):.0%} {'more' if pct > 0 else 'fewer'} nurses"


def _add_staff(read: _Reader, spec: ExperimentSpec, base: dict, cv: bool, days: int):
    change, phrase = _rn_change(read, spec.overrides)
    uplift = 1.0 + change
    rostered = base["staffing"]["on_duty"]
    name = "more_nurses" if change > 0 else "fewer_nurses"
    arms = [base, _variant(base, name, staffing={"on_duty": rostered * uplift})]
    compare = bool(spec.overrides.get("compare_sterile_tech_plus_1", True))
    per_minute = read.econ("assumed_or_minute_cost_usd")
    per_day = 1.0 / days
    metrics = [
        _pair("cases_per_day", "cases/day", lambda a: total(a, "completed", per_day)),
        MetricDef("net_margin_impact_usd", "usd", scenario=_net_impact(1, per_minute)),
    ]
    techs = read.resource("sterile_processing_tech_count")

    def wait(a):
        return ratio(a, "instrument_wait_min", "instrument_wait_events")

    if cv and not compare:
        metrics[1:1] = [_pair("instrument_wait_min", "min", wait)]
    if cv and compare:
        arms.append(_variant(base, "one_more_sterile_tech", sterile={"techs": techs + 1}))
        tech_cost = read.econ("sterile_tech_mean_hourly_usd") * RN_SHIFT_HOURS * days
        metrics[1:1] = [_pair("instrument_wait_min", "min", wait)]
        metrics += [
            _pair(
                "sterile_alt_cases_per_day",
                "cases/day",
                lambda a: total(a, "completed", per_day),
                arm=2,
            ),
            _pair("sterile_alt_instrument_wait_min", "min", wait, arm=2),
            MetricDef(
                "sterile_alt_net_margin_impact_usd",
                "usd",
                scenario=_net_impact(2, per_minute, offset=-tech_cost),
            ),
            # Not shown as cards (no shared baseline key); used for the findings below.
            _pair("_wait_hours", "h", lambda a: total(a, "instrument_wait_min", 1 / 60), arm=2),
            _pair("_wait_share", "pct", lambda a: ratio(a, "instrument_wait_events", "completed")),
        ]

    def bottlenecks(m: Means) -> list[BottleneckFinding]:
        rn_net = m["scenario.net_margin_impact_usd"]
        nurses = _finding(
            "STAFFING",
            "RN circulator headcount",
            0.0 if rn_net <= 0 else 0.5,
            f"Rooms already have a circulator on all but short-staffed days, so {phrase} "
            f"changes {_span(spec)[0]} by ${rn_net:,.0f}."
            if change > 0
            else f"Rooms need {len(ROOMS)} circulators a day; with {phrase}, payroll falls but "
            f"backfill on short-staffed days rises, changing {_span(spec)[0]} by ${rn_net:,.0f}.",
        )
        if not cv:
            return [
                nurses,
                _finding(
                    "EHR",
                    "TURNOVER_DELAY",
                    0.3,
                    "Delay codes do not separate sterile processing waits from nursing work, so "
                    "the real constraint is not visible.",
                ),
            ]
        if not compare:
            return [
                nurses,
                _finding(
                    "CV_SENSOR",
                    "instrument_wait events",
                    0.3,
                    f"Instrument waits average {m['baseline.instrument_wait_min']:.1f} min and "
                    f"are {m['scenario.instrument_wait_min']:.1f} min with {phrase}: sterile "
                    "processing, not nursing, sets the pace of instrument turnaround.",
                ),
            ]
        before, after = m["baseline._wait_hours"], m["scenario._wait_hours"]
        return [
            _finding(
                "CV_SENSOR",
                "instrument_wait events",
                m["baseline._wait_share"],
                f"Cameras see {m['baseline._wait_share']:.0%} of cases wait "
                f"{m['baseline.instrument_wait_min']:.1f} min for a sterile instrument set.",
            ),
            _finding(
                "STAFFING",
                f"Sterile processing ({techs} techs)",
                (before - after) / before if before else 0.0,
                f"One more tech cuts instrument waiting from {before:.0f} to {after:.0f} hours "
                f"over the period, worth ${m['scenario.sterile_alt_net_margin_impact_usd']:,.0f} "
                "net.",
            ),
            nurses,
        ]

    def notes(m: Means) -> list[str]:
        lines = [
            f"Net margin = payroll added, against non-operating room time saved at "
            f"${per_minute:.0f} per OR minute (assumed)."
            if change > 0
            else f"Net margin = payroll saved, minus backfill overtime and added non-operating "
            f"room time at ${per_minute:.0f} per OR minute (assumed).",
            "Booked case volume is the same in every arm, so cases per day does not move.",
        ]
        if cv and compare:
            lines.append("'sterile_alt_*' metrics add 1 sterile processing tech instead of nurses.")
        elif not cv:
            lines.append("Back-office only: instrument waits are not modelled.")
        return lines

    return Experiment(arms, metrics, days, bottlenecks, notes)


def _cv_supply_savings(read: _Reader, spec: ExperimentSpec, base: dict, cv: bool, days: int):
    target = float(spec.overrides.get("target_waste_rate", 0.05))
    if not cv:
        # The ERP records pulls, not what is opened and discarded, so there is nothing for
        # preference cards to learn from. The only supply loss it shows is rush orders.
        rush = read.econ("rush_order_cost_90d_usd") * days / WINDOW_OPERATING_DAYS
        metrics = [
            MetricDef("supply_waste_cost_usd", "usd", constant(rush), constant(rush)),
            MetricDef("net_savings_usd", "usd", constant(0.0)),
        ]

        def erp_only(m: Means) -> list[BottleneckFinding]:
            return [
                _finding(
                    "SUPPLY_CHAIN",
                    "ERP pull records",
                    0.1,
                    "The ERP records items pulled, not items opened and discarded in the room.",
                )
            ]

        def erp_notes(m: Means) -> list[str]:
            return [
                "Back-office only: in-room waste is not observed, so the preference-card change "
                "has nothing to act on. The waste shown is ERP rush-order cost, held constant."
            ]

        return Experiment([base], metrics, days, erp_only, erp_notes)

    share = read.prob("preference_card_waste_case")
    wasteful_cases = share * read.econ("completed_cases_90d")
    cost = read.econ("waste_cost_90d_usd") / wasteful_cases
    waste = {
        "case_share": share,
        "cost": _ms(cost, cost * WASTE_COST_SPREAD),
        "target_share": None,
        "learn_days": PREFERENCE_CARD_LEARN_DAYS,
    }
    # Waste depends only on which cases are completed, so the tray and sterile-processing
    # mechanisms are switched off here: they cannot change these metrics and this is the
    # longest horizon to simulate.
    today = _variant(base, "baseline", waste=waste, tray=None, sterile=None)
    arms = [today, _variant(today, "auto_preference_cards", waste={"target_share": target})]
    metrics = [
        _pair("supply_waste_cost_usd", "usd", lambda a: total(a, "waste_usd")),
        _pair(
            "opened_unused_rate_pct", "pct", lambda a: ratio(a, "waste_cases", "completed", 100.0)
        ),
        MetricDef(
            "net_savings_usd",
            "usd",
            scenario=Formula(num=[(0, "waste_usd", 1.0), (1, "waste_usd", -1.0)]),
        ),
    ]

    def bottlenecks(m: Means) -> list[BottleneckFinding]:
        before, after = m["baseline.supply_waste_cost_usd"], m["scenario.supply_waste_cost_usd"]
        rate = m["baseline.opened_unused_rate_pct"]
        return [
            _finding(
                "CV_SENSOR",
                "Opened-but-unused consumables",
                (before - after) / before if before else 0.0,
                f"Cameras see {rate:.1f}% of cases open a high-cost consumable that goes unused.",
            ),
            _finding(
                "SUPPLY_CHAIN",
                "Surgical preference cards",
                rate / 100,
                f"Cards that learn toward a {target:.0%} waste rate cut waste from "
                f"${before:,.0f} to ${after:,.0f}.",
            ),
        ]

    def notes(m: Means) -> list[str]:
        return [
            f"Preference cards close most of the gap to a {target:.0%} waste rate within about "
            f"{PREFERENCE_CARD_LEARN_DAYS:.0f} operating days (assumed learning rate)."
        ]

    return Experiment(arms, metrics, days, bottlenecks, notes)


def _vending_machine(read: _Reader, spec: ExperimentSpec, base: dict, cv: bool, days: int):
    breach_p = float(spec.overrides.get("sterility_breach_prob", 0.84))
    claim = _ms(*CLAIM_USD)
    today = _variant(
        base,
        "baseline",
        liability={"claim_p_per_case": BASELINE_CLAIM_P_PER_CASE, "claim": claim},
        regulatory_hazard_per_day=BASELINE_SHUTDOWN_P_PER_QUARTER / WINDOW_OPERATING_DAYS,
    )
    vending = {
        "sales_per_day": VENDING_SALES_PER_DAY,
        "price_usd": VENDING_PRICE_USD,
        "breach_p": breach_p,
        "detect_p_per_breach": VENDING_DETECT_P_PER_BREACH,
        "claim_p_per_breach": VENDING_CLAIM_P_PER_BREACH,
        "claim": claim,
    }
    arms = [today, _variant(today, "vending_machine", vending=vending)]

    def revenue(a):
        return Formula(num=[(a, "revenue_usd", 1.0), (a, "vending_sales_usd", 1.0)])

    metrics = [
        _pair("quarterly_revenue_usd", "usd", revenue),
        _pair("regulatory_shutdown_prob_pct", "pct", lambda a: total(a, "shutdown", 100.0)),
        _pair("malpractice_exposure_usd", "usd", lambda a: total(a, "liability_usd")),
    ]
    if cv:
        metrics.append(
            _pair(
                "sterility_breach_prob_pct",
                "pct",
                lambda a: ratio(a, "breaches", "vending_sales", 100.0),
            )
        )

    def bottlenecks(m: Means) -> list[BottleneckFinding]:
        shutdown = m["scenario.regulatory_shutdown_prob_pct"]
        findings = [
            _finding(
                "EHR",
                "CMS compliance",
                shutdown / 100,
                f"Regulators shut the clinic down in {shutdown:.1f}% of simulated "
                f"{_span(spec)[1]}.",
            ),
            _finding(
                "SUPPLY_CHAIN",
                "Implant chain of custody",
                breach_p,
                "Lot traceability ends at the vending coil.",
            ),
        ]
        if cv:
            breach = m["scenario.sterility_breach_prob_pct"]
            findings.insert(
                0,
                _finding(
                    "CV_SENSOR",
                    "Lobby vending machine",
                    breach / 100,
                    f"Simulated camera feed shows sterility breached on {breach:.0f}% of "
                    "dispensed parts.",
                ),
            )
        return findings

    def notes(m: Means) -> list[str]:
        shutdowns = round(m["scenario.regulatory_shutdown_prob_pct"] / 100 * spec.iterations)
        return [
            f"Across {spec.iterations:,} simulated timelines, regulators shut down the clinic "
            f"in {shutdowns:,} runs. Please don't.",
            "Sales volume, detection and claim rates for the vending machine are invented.",
        ]

    return Experiment(arms, metrics, days, bottlenecks, notes)


# --- Clinic operations: one lever per experiment ------------------------------------------
# Each lever changes one thing the engine already simulates. The override that names it:
#   cancel_rate_scale      same-day cancellation rate x scale (0.5 halves it)
#   daily_cases_delta      booked cases per day +/- n (rooms still cap the day)
#   turnover_delta_min     room turnover +/- n minutes
#   start_delay_scale      case start lateness x scale (0 = every case starts on time)
#   close_room             "OR-1".."OR-4": the room is closed and its cases are not rebooked
#   callout_scale          staff call-out rate x scale
#   sterile_tech_delta     sterile processing techs +/- n (camera data only)
OPERATIONS_LEVERS = (
    "cancel_rate_scale",
    "daily_cases_delta",
    "turnover_delta_min",
    "start_delay_scale",
    "close_room",
    "callout_scale",
    "sterile_tech_delta",
)
MIN_TURNOVER_MIN = 5.0


def _operations_lever(overrides: dict) -> str:
    levers = [k for k in OPERATIONS_LEVERS if k in overrides]
    if len(levers) != 1:
        raise ValueError(f"An operations experiment needs exactly one lever, got {levers}")
    return levers[0]


def _close_room(base: dict, room: str) -> dict:
    """The clinic without one room; tray and cohort indexes follow the rooms that remain."""
    closed = ROOMS.index(room)
    rooms = [r for i, r in enumerate(base["rooms"]) if i != closed]

    def moved(section: dict | None) -> dict | None:
        if section is None or section["room"] == closed:
            return None
        return {**section, "room": section["room"] - (section["room"] > closed)}

    return _variant(
        base,
        f"close_{room.lower().replace('-', '')}",
        rooms=rooms,
        cohort=moved(base["cohort"]),
        tray=moved(base["tray"]),
        staffing={"min_present": len(rooms)},
    )


def _operations(read: _Reader, spec: ExperimentSpec, base: dict, cv: bool, days: int):
    lever = _operations_lever(spec.overrides)
    value = spec.overrides[lever]
    per_minute = read.econ("assumed_or_minute_cost_usd")
    techs = read.resource("sterile_processing_tech_count")
    lever_cost = 0.0  # what the change itself costs over the period, outside the simulation
    staffing, turnover = base["staffing"], base["turnover"]

    if lever == "cancel_rate_scale":
        changed = _variant(base, "cancellations", cancel_p=base["cancel_p"] * float(value))
    elif lever == "daily_cases_delta":
        volume = max(1, base["volume_min"] + int(value))
        changed = _variant(base, "booked_volume", volume_min=volume)
    elif lever == "turnover_delta_min":

        def shifted(dist: dict) -> dict:
            return _ms(max(MIN_TURNOVER_MIN, dist["mean"] + float(value)), dist["std"])

        changed = _variant(
            base,
            "turnover",
            turnover={k: shifted(turnover[k]) for k in ("key_on_shift", "key_off_shift")},
        )
    elif lever == "start_delay_scale":
        scale = float(value)
        own = _ms(base["own_delay"]["mean"] * scale, base["own_delay"]["std"] * scale)
        observed = base["cohort"]["observed_delay"]
        if observed is not None:
            observed = _ms(observed["mean"] * scale, observed["std"] * scale)
        changed = _variant(base, "start_delay", own_delay=own, cohort={"observed_delay": observed})
    elif lever == "close_room":
        changed = _close_room(base, str(value))
    elif lever == "callout_scale":
        changed = _variant(
            base, "callouts", staffing={"callout_p": staffing["callout_p"] * float(value)}
        )
    else:  # sterile_tech_delta
        delta = int(value)
        hours = RN_SHIFT_HOURS * days
        lever_cost = delta * read.econ("sterile_tech_mean_hourly_usd") * hours
        if cv:
            changed = _variant(base, "sterile_techs", sterile={"techs": max(1, techs + delta)})
        else:
            # Without cameras instrument waits are not modelled: only the payroll shows.
            changed = _variant(base, "sterile_techs")
    arms = [base, changed]

    def staff_cost(a):
        return Formula(num=[(a, "rn_payroll_usd", 1.0), (a, "backfill_usd", 1.0)])

    def revenue(a):
        return Formula(num=[(a, "revenue_usd", 1.0)])

    def overtime(a):
        return total(a, "overrun_min", per_minute)

    focus = {
        "cancel_rate_scale": _pair(
            "cancellation_rate_pct",
            "pct",
            lambda a: Formula(
                num=[(a, "cancelled", 1.0)],
                den=[(a, "cancelled", 1.0), (a, "completed", 1.0)],
                scale=100.0,
            ),
        ),
        "turnover_delta_min": _pair(
            "turnover_min", "min", lambda a: ratio(a, "turnover_min", "turnovers")
        ),
        "callout_scale": _pair("staff_cost_usd", "usd", staff_cost),
        "sterile_tech_delta": _pair(
            "instrument_wait_per_case_min",
            "min",
            lambda a: ratio(a, "instrument_wait_min", "completed"),
        ),
    }.get(
        lever,
        _pair("avg_start_delay_min", "min", lambda a: ratio(a, "delay_min", "completed")),
    )
    metrics = [focus] if lever != "sterile_tech_delta" or cv else []
    metrics += [
        _pair("quarterly_cases", "cases", lambda a: total(a, "completed")),
        _pair("quarterly_revenue_usd", "usd", revenue),
        _pair("room_overtime_cost_usd", "usd", overtime),
    ]
    net_terms = []
    for arm, sign in ((1, 1.0), (0, -1.0)):
        net_terms += [
            (arm, "revenue_usd", sign),
            (arm, "overrun_min", -sign * per_minute),
            (arm, "rn_payroll_usd", -sign),
            (arm, "backfill_usd", -sign),
        ]
    metrics.append(
        MetricDef("net_ops_impact_usd", "usd", scenario=Formula(num=net_terms, offset=-lever_cost))
    )

    def bottlenecks(m: Means) -> list[BottleneckFinding]:
        return _operations_findings(lever, value, m, cv, techs, lever_cost)

    def notes(m: Means) -> list[str]:
        lines = [
            f"Lever: {_operations_text(lever, value)}.",
            "Net financial impact = revenue change, minus the change in OR overtime (room time "
            "past "
            f"its booked finish, ${per_minute:.0f} per OR minute, assumed), minus the change in "
            "RN payroll and backfill"
            + (", minus the added techs' wages." if lever == "sterile_tech_delta" else ".")
            + " Per-case costs (supplies, implants, anesthesia) are not in the data.",
        ]
        if lever == "daily_cases_delta":
            lines.append(
                "Assumes the extra cases can be booked; rooms still cap how many fit in a day."
            )
        if lever == "close_room":
            lines.append(
                "Cases the remaining rooms cannot fit are lost, not rebooked; staff stay the same."
            )
        if lever == "sterile_tech_delta" and not cv:
            lines.append(
                "Back-office only: instrument waits are not modelled, so only the techs' wages "
                "show."
            )
        return lines

    return Experiment(arms, metrics, days, bottlenecks, notes)


def _operations_text(lever: str, value) -> str:
    """A plain description of the change, e.g. "cut same-day cancellations by 50%"."""
    if lever == "close_room":
        return f"close {value}"
    if lever in ("daily_cases_delta", "sterile_tech_delta", "turnover_delta_min"):
        n = abs(float(value))
        count = f"{n:g}"
        if lever == "daily_cases_delta":
            noun = "case" if n == 1 else "cases"
            return f"book {count} {'more' if value > 0 else 'fewer'} {noun} a day"
        if lever == "sterile_tech_delta":
            noun = "tech" if n == 1 else "techs"
            verb = "add" if value > 0 else "remove"
            return f"{verb} {count} sterile processing {noun}"
        return f"make room turnover {count} min {'slower' if value > 0 else 'faster'}"
    scale = float(value)
    what = {
        "cancel_rate_scale": "same-day cancellations",
        "start_delay_scale": "case start lateness",
        "callout_scale": "staff call-outs",
    }[lever]
    if scale == 0:
        return f"eliminate {what}"
    change = abs(1 - scale)
    return f"{'cut' if scale < 1 else 'raise'} {what} by {change:.0%}"


def _operations_findings(
    lever: str, value, m: Means, cv: bool, techs: int, lever_cost: float
) -> list[BottleneckFinding]:
    cases0, cases1 = m["baseline.quarterly_cases"], m["scenario.quarterly_cases"]
    ot0, ot1 = m["baseline.room_overtime_cost_usd"], m["scenario.room_overtime_cost_usd"]
    net = m["scenario.net_ops_impact_usd"]
    text = _operations_text(lever, value)
    cases = _finding(
        "EHR",
        "Completed cases",
        abs(cases1 - cases0) / cases0 if cases0 else 0.0,
        f"To {text}: completed cases go from {cases0:,.0f} to {cases1:,.0f} and OR overtime "
        f"cost from ${ot0:,.0f} to ${ot1:,.0f}, for a net ${net:,.0f}.",
    )
    if lever == "cancel_rate_scale":
        rate0 = m["baseline.cancellation_rate_pct"]
        lead = _finding(
            "EHR",
            "Same-day cancellations",
            rate0 / 100,
            f"{rate0:.1f}% of booked cases cancel on the day; the change takes that to "
            f"{m['scenario.cancellation_rate_pct']:.1f}%.",
        )
    elif lever == "turnover_delta_min":
        t0, t1 = m["baseline.turnover_min"], m["scenario.turnover_min"]
        lead = _finding(
            "CV_SENSOR" if cv else "EHR",
            "OR turnover",
            abs(t1 - t0) / t0 if t0 else 0.0,
            f"Average turnover goes from {t0:.1f} to {t1:.1f} min"
            + ("." if cv else " (from the planning standard; cameras would measure it)."),
        )
    elif lever == "callout_scale":
        s0, s1 = m["baseline.staff_cost_usd"], m["scenario.staff_cost_usd"]
        lead = _finding(
            "STAFFING",
            "Staff call-outs",
            abs(s1 - s0) / s0 if s0 else 0.0,
            f"RN payroll plus backfill goes from ${s0:,.0f} to ${s1:,.0f}: fewer call-outs "
            "means fewer short-staffed days paid at the backfill rate."
            if s1 <= s0
            else f"RN payroll plus backfill goes from ${s0:,.0f} to ${s1:,.0f}.",
        )
    elif lever == "sterile_tech_delta":
        if not cv:
            lead = _finding(
                "STAFFING",
                f"Sterile processing ({techs} techs)",
                0.3,
                f"Back-office data sees the techs' wages (${lever_cost:,.0f}) but not the "
                "instrument waits they would change.",
            )
        else:
            w0 = m["baseline.instrument_wait_per_case_min"]
            w1 = m["scenario.instrument_wait_per_case_min"]
            lead = _finding(
                "CV_SENSOR",
                f"Sterile processing ({techs} techs)",
                abs(w1 - w0) / w0 if w0 else 0.0,
                f"Cameras time instrument waits: {w0:.1f} min per case today, {w1:.1f} min "
                f"after the change. The techs' wages are ${lever_cost:,.0f}.",
            )
    else:
        d0, d1 = m["baseline.avg_start_delay_min"], m["scenario.avg_start_delay_min"]
        entity = {
            "daily_cases_delta": "Booked case volume",
            "start_delay_scale": "Case start lateness",
            "close_room": f"{value} closure",
        }[lever]
        lead = _finding(
            "EHR",
            entity,
            abs(d1 - d0) / d0 if d0 else 0.0,
            f"Average case start delay goes from {d0:.1f} to {d1:.1f} min.",
        )
    return [lead, cases]


def _finding(source: str, entity: str, score: float, summary: str) -> BottleneckFinding:
    return BottleneckFinding(
        source_system=source, entity=entity, impact_score=_clamp(score), summary=summary
    )


_SCENARIOS = {
    "or3_bottleneck": _or3_bottleneck,
    "fire_sarah": _fire_sarah,
    "add_staff_10pct": _add_staff,
    "cv_supply_savings": _cv_supply_savings,
    "vending_machine": _vending_machine,
    "operations": _operations,
}


def build_experiment(baseline: TwinBaseline, spec: ExperimentSpec) -> Experiment:
    read = _Reader(baseline)
    cv = spec.include_cv_telemetry
    days = max(1, round(spec.horizon_days * OPERATING_DAY_SHARE))
    return _SCENARIOS[spec.scenario_id](read, spec, _base_arm(read, cv), cv, days)
