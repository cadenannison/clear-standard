"""Turns a SimulationResult into an EvidencePacket.

Narration is deterministic and needs no LLM API key. Mock results use fixed scripts; live
results use narratives that branch on the sign and size of every change they describe.
"""

import re
from collections.abc import Callable

from contracts.schemas import (
    AuditReceipt,
    BottleneckFinding,
    ChartPoint,
    DeltaCard,
    EvidencePacket,
    MetricBand,
    ScenarioId,
    SimulationResult,
)

CV_SOURCE = "OR Overhead CV & Audio Sensors"
BACK_OFFICE_SOURCES = [
    "EHR Case Log",
    "HR System",
    "Staff Scheduling",
    "Supply Chain & Inventory",
]

# metric key -> (label, higher_is_better)
METRIC_CATALOG: dict[str, tuple[str, bool]] = {
    "avg_delay_min": ("OR-3 PM Ortho avg delay", False),
    "supply_run_min": ("Mid-case supply run", False),
    "sku007_stockout_rate_pct": ("SKU-007 stockout rate", False),
    "on_time_start_pct": ("On-time starts", True),
    "overtime_cost_usd": ("Overtime cost (quarter)", False),
    "quarterly_cases": ("Cases per quarter", True),
    "turnover_min": ("Room turnover", False),
    "float_assist_coverage_pct": ("Float assist coverage", True),
    "quarterly_revenue_usd": ("Quarterly revenue", True),
    "rn_payroll_usd": ("RN payroll (quarter)", False),
    "net_quarterly_impact_usd": ("Net quarterly margin impact", True),
    "cases_per_day": ("Cases per day (+10% RNs)", True),
    "instrument_wait_min": ("Instrument wait (+10% RNs)", False),
    "net_margin_impact_usd": ("Net margin (+10% RNs)", True),
    "sterile_alt_cases_per_day": ("Cases per day (+1 sterile tech)", True),
    "sterile_alt_instrument_wait_min": ("Instrument wait (+1 sterile tech)", False),
    "sterile_alt_net_margin_impact_usd": ("Net margin (+1 sterile tech)", True),
    "supply_waste_cost_usd": ("Supply waste (18 months)", False),
    "opened_unused_rate_pct": ("Opened-but-unused rate", False),
    "supply_spend_usd": ("Supply spend (18 months)", False),
    "net_savings_usd": ("Net savings (18 months)", True),
    "regulatory_shutdown_prob_pct": ("Regulatory shutdown probability", False),
    "malpractice_exposure_usd": ("Malpractice exposure", False),
    "sterility_breach_prob_pct": ("Sterility breach probability", False),
    # Operations experiments (live only)
    "cancellation_rate_pct": ("Same-day cancellation rate", False),
    "avg_start_delay_min": ("Avg case start delay", False),
    "room_overtime_cost_usd": ("OR overtime cost (quarter)", False),
    "staff_cost_usd": ("RN payroll + backfill (quarter)", False),
    "instrument_wait_per_case_min": ("Instrument wait per case", False),
    "net_ops_impact_usd": ("Net financial impact (quarter)", True),
}

PRIMARY_METRIC: dict[ScenarioId, str] = {
    "or3_bottleneck": "avg_delay_min",
    "fire_sarah": "quarterly_cases",
    "add_staff_10pct": "cases_per_day",
    "cv_supply_savings": "supply_waste_cost_usd",
    "vending_machine": "quarterly_revenue_usd",
    "operations": "quarterly_cases",
}

# Live "net" metrics have a zero baseline, which cannot anchor a chart, so live runs chart a
# metric with a real baseline instead.
LIVE_PRIMARY_METRIC: dict[tuple[ScenarioId, bool], str] = {
    ("or3_bottleneck", True): "avg_delay_min",
    ("or3_bottleneck", False): "avg_delay_min",
    ("fire_sarah", True): "turnover_min",
    ("fire_sarah", False): "rn_payroll_usd",
    ("add_staff_10pct", True): "sterile_alt_instrument_wait_min",
    ("add_staff_10pct", False): "cases_per_day",
    ("cv_supply_savings", True): "supply_waste_cost_usd",
    ("cv_supply_savings", False): "supply_waste_cost_usd",
    ("vending_machine", True): "quarterly_revenue_usd",
    ("vending_machine", False): "quarterly_revenue_usd",
    ("operations", True): "quarterly_cases",
    ("operations", False): "quarterly_cases",
}

# Operations experiments chart the metric their lever acts on first (it has a real baseline).
_OPERATIONS_CHART: dict[str, str] = {
    "cancel_rate_scale": "cancellation_rate_pct",
    "daily_cases_delta": "quarterly_cases",
    "turnover_delta_min": "turnover_min",
    "start_delay_scale": "avg_start_delay_min",
    "close_room": "quarterly_cases",
    "callout_scale": "staff_cost_usd",
    "sterile_tech_delta": "instrument_wait_per_case_min",
}

# Live metrics that mean something narrower than their catalog label.
LIVE_LABELS: dict[tuple[ScenarioId, bool, str], str] = {
    # Without cameras the engine reports ERP rush-order cost under the waste key.
    ("cv_supply_savings", False, "supply_waste_cost_usd"): "ERP rush-order cost (18 months)",
}

# horizon_days -> (label span, adjective, "over ..." phrase) for live wording
_PERIODS: dict[int, tuple[str, str, str]] = {
    30: ("month", "monthly", "the month"),
    60: ("2 months", "two-month", "two months"),
    90: ("quarter", "quarterly", "the quarter"),
    180: ("6 months", "six-month", "six months"),
    365: ("year", "annual", "the year"),
    540: ("18 months", "18-month", "18 months"),
}

# Live labels whose period is in the name, for horizons other than a quarter.
_LIVE_PERIOD_LABELS: dict[str, str] = {
    "quarterly_cases": "Cases ({span})",
    "quarterly_revenue_usd": "Revenue ({span})",
    "net_quarterly_impact_usd": "Net margin impact ({span})",
}


def _period(days: int) -> tuple[str, str, str]:
    return _PERIODS.get(days, (f"{days} days", f"{days}-day", f"{days} days"))


def _rn_change(overrides: dict | None) -> tuple[str, str]:
    """(short label, phrase) for the experiment's RN change: ("+10% RNs", "10% more RNs")."""
    overrides = overrides or {}
    if "rn_circulator_count_delta" in overrides:
        count = int(overrides["rn_circulator_count_delta"])
        word = "more" if count > 0 else "fewer"
        noun = "RN" if abs(count) == 1 else "RNs"
        return f"{count:+d} {noun}", f"{abs(count)} {word} {noun}"
    pct = round(100 * float(overrides.get("rn_circulator_pct_delta", 0.1)))
    return f"{pct:+d}% RNs", f"{abs(pct)}% {'more' if pct > 0 else 'fewer'} RNs"


def _rn_added(overrides: dict | None) -> bool:
    overrides = overrides or {}
    if "rn_circulator_count_delta" in overrides:
        return int(overrides["rn_circulator_count_delta"]) > 0
    return float(overrides.get("rn_circulator_pct_delta", 0.1)) > 0


# Changes smaller than this share of the baseline read as noise.
_NEUTRAL_THRESHOLD = 0.05


def _usd(value: float) -> str:
    sign = "-" if value < 0 else ""
    amount = abs(value)
    if amount >= 1_000_000:
        return f"{sign}${amount / 1_000_000:.2f}M"
    if amount >= 1_000:
        return f"{sign}${amount / 1_000:.1f}K"
    return f"{sign}${amount:,.0f}"


def _number(value: float) -> str:
    return f"{value:,.2f}".rstrip("0").rstrip(".")


def _format(value: float, unit: str) -> str:
    if unit == "usd":
        return _usd(value)
    if unit == "pct":
        return f"{value:.1f}%"
    if unit == "min":
        return f"{value:.1f} min"
    if unit == "cases":
        return f"{value:,.0f} cases"
    return f"{_number(value)} {unit}"


def _format_delta(base: float, new: float, unit: str, live: bool = False) -> str:
    if live:
        if _format(base, unit) == _format(new, unit):
            return "no change"
        if unit == "cases":
            base, new = round(base), round(new)
    delta = round(new - base, 4)
    if delta == 0 or (unit == "cases" and round(delta) == 0):
        return "no change"
    sign = "+" if delta > 0 else "-"
    if unit == "pct":
        return f"{sign}{abs(delta):.1f} pts"
    text = f"{sign}{_format(abs(delta), unit)}"
    if base != 0:
        ratio = delta / abs(base)
        text += f" ({ratio:+.1%})" if abs(ratio) < 0.01 else f" ({ratio:+.0%})"
    return text


def _sentiment(key: str, base: float, new: float) -> str:
    delta = new - base
    negligible = delta == 0 or (base != 0 and abs(delta / base) < _NEUTRAL_THRESHOLD)
    if negligible or key not in METRIC_CATALOG:
        return "neutral"
    higher_is_better = METRIC_CATALOG[key][1]
    return "positive" if (delta > 0) == higher_is_better else "negative"


def _label(key: str, res: SimulationResult, overrides: dict | None = None) -> str:
    label = METRIC_CATALOG[key][0] if key in METRIC_CATALOG else key.replace("_", " ").title()
    if res.engine_mode != "live":
        return label
    label = LIVE_LABELS.get((res.scenario_id, res.include_cv_telemetry, key), label)
    span = _period(res.horizon_days)[0]
    if res.horizon_days != 90 and key in _LIVE_PERIOD_LABELS:
        label = _LIVE_PERIOD_LABELS[key].format(span=span)
    label = label.replace("(+10% RNs)", f"({_rn_change(overrides)[0]})")
    return re.sub(r"\((quarter|18 months)\)", f"({span})", label)


def _delta_cards(res: SimulationResult, overrides: dict | None = None) -> list[DeltaCard]:
    cards = []
    for key, base in res.baseline_metrics.items():
        new = res.scenario_metrics.get(key)
        if new is None:
            continue
        live = res.engine_mode == "live"
        delta = _format_delta(base.mean, new.mean, base.unit, live)
        sentiment = _sentiment(key, base.mean, new.mean)
        if live and delta == "no change":
            sentiment = "neutral"
        cards.append(
            DeltaCard(
                label=_label(key, res, overrides),
                baseline_value=_format(base.mean, base.unit),
                scenario_value=_format(new.mean, new.unit),
                delta_display=delta,
                sentiment=sentiment,
            )
        )
    return cards


def _operations_lever(overrides: dict | None) -> str | None:
    return next((k for k in _OPERATIONS_CHART if k in (overrides or {})), None)


def _chart_key(res: SimulationResult, overrides: dict | None = None) -> str | None:
    shared = [k for k in res.baseline_metrics if k in res.scenario_metrics]
    preferred = PRIMARY_METRIC[res.scenario_id]
    if res.engine_mode == "live":
        live = LIVE_PRIMARY_METRIC[(res.scenario_id, res.include_cv_telemetry)]
        lever = _operations_lever(overrides) if res.scenario_id == "operations" else None
        for key in (_OPERATIONS_CHART[lever] if lever else live, live, preferred):
            if key in shared and res.baseline_metrics[key].p50 != 0:
                return key
    elif preferred in shared:
        return preferred
    return next((k for k in shared if res.baseline_metrics[k].p50 != 0), None)


def _chart(res: SimulationResult, overrides: dict | None = None) -> tuple[str, list[ChartPoint]]:
    key = _chart_key(res, overrides)
    if key is None or res.baseline_metrics[key].p50 == 0:
        return "No comparable distribution available", []
    base, new = res.baseline_metrics[key], res.scenario_metrics[key]
    anchor = abs(base.p50)

    def point(bucket: str) -> ChartPoint:
        return ChartPoint(
            bucket=bucket,
            baseline_pct=round(getattr(base, bucket) / anchor * 100, 2),
            scenario_pct=round(getattr(new, bucket) / anchor * 100, 2),
        )

    title = f"{_label(key, res, overrides)}: p10 / p50 / p90 (% of baseline median)"
    return title, [point(b) for b in ("p10", "p50", "p90")]


class _Values:
    """Formatted metric lookups for the scripted narratives."""

    def __init__(self, res: SimulationResult):
        self.res = res

    def base(self, key: str) -> str:
        return self._text(self.res.baseline_metrics[key])

    def new(self, key: str) -> str:
        return self._text(self.res.scenario_metrics[key])

    def diff(self, key: str) -> str:
        base, new = self.res.baseline_metrics[key], self.res.scenario_metrics[key]
        return _format(abs(round(new.mean - base.mean, 4)), base.unit)

    @staticmethod
    def _text(band: MetricBand) -> str:
        return _format(band.mean, band.unit)


Narrative = tuple[str, str, str]


def _or3_on(v: _Values) -> Narrative:
    return (
        f"A missing arthroscopy tray, not turnover, is making OR-3 run "
        f"{v.base('avg_delay_min')} late",
        f"Cameras show staff leaving OR-3 for {v.base('supply_run_min')} to hunt for SKU-007, "
        f"which is out of stock on {v.base('sku007_stockout_rate_pct')} of afternoon Ortho "
        f"cases. Fixing the par level cuts average delay from {v.base('avg_delay_min')} to "
        f"{v.new('avg_delay_min')} and saves {v.diff('overtime_cost_usd')} in overtime.",
        "Raise the OR-3 SKU-007 Arthroscopy Tray par level to 4 and turn on auto-reorder.",
    )


def _or3_off(v: _Values) -> Narrative:
    return (
        "Back-office logs show OR-3 stockouts and delays but cannot connect them",
        f"The ERP logs end-of-day SKU-007 stockouts and the EHR logs a generic TURNOVER_DELAY. "
        f"Without camera telemetry nothing proves staff leave the room mid-case, or quantifies "
        f"the 13.8 min surgical stall seen with cameras on. A general turnover push moves "
        f"average delay only from {v.base('avg_delay_min')} to {v.new('avg_delay_min')}.",
        "Turn on OR camera telemetry to find the root cause before spending on turnover fixes.",
    )


def _sarah_on(v: _Values) -> Narrative:
    return (
        f"Letting Sarah Chen go: {v.new('net_quarterly_impact_usd')} net quarterly margin impact",
        f"Sarah covers 65% of cross-room float assists. Without her, turnover rises from "
        f"{v.base('turnover_min')} to {v.new('turnover_min')} and quarterly cases fall from "
        f"{v.base('quarterly_cases')} to {v.new('quarterly_cases')}. Net quarterly margin "
        f"impact is {v.new('net_quarterly_impact_usd')} after {v.diff('rn_payroll_usd')} in "
        f"payroll savings. This is margin, not gross revenue.",
        "Rehire or replace Sarah's float role, and cross-train at least two RNs to cover it.",
    )


def _sarah_off(v: _Values) -> Narrative:
    return (
        f"HR and payroll data suggest a {v.new('net_quarterly_impact_usd')} net quarterly "
        f"margin gain",
        f"Back-office records show EMP-014 as 1 of 12 identical RN circulators. The model sees "
        f"{v.diff('rn_payroll_usd')} in payroll savings, partly offset by backfill, and almost "
        f"no change in throughput. It cannot see float coverage at all.",
        "Do not act on this estimate alone: back-office data cannot measure in-room contribution.",
    )


def _staff_on(v: _Values) -> Narrative:
    gain = v.res.scenario_metrics["sterile_alt_cases_per_day"].mean
    gain -= v.res.baseline_metrics["sterile_alt_cases_per_day"].mean
    return (
        "Sterile processing is the bottleneck, so more nurses will not add cases",
        f"Adding 10% more RNs leaves throughput at {v.new('cases_per_day')} and costs margin "
        f"({v.new('net_margin_impact_usd')}). Moving that budget to 1 sterile processing tech "
        f"unlocks +{_number(round(gain, 2))} cases/day and "
        f"{v.new('sterile_alt_net_margin_impact_usd')} net margin.",
        "Hire 1 sterile processing tech instead of adding 10% more RNs.",
    )


def _staff_off(v: _Values) -> Narrative:
    return (
        "On paper, 10% more nurses looks like 10% more surgery",
        f"Schedules alone imply linear gains: {v.base('cases_per_day')} to "
        f"{v.new('cases_per_day')}, worth {v.new('net_margin_impact_usd')}. Nothing in the "
        f"back-office data tests whether nursing is actually the constraint.",
        "Verify the real constraint with OR camera telemetry before hiring.",
    )


def _supply_on(v: _Values) -> Narrative:
    return (
        f"Camera-driven preference cards save about {v.new('net_savings_usd')} over 18 months",
        f"Cameras find {v.base('opened_unused_rate_pct')} of opened consumables go unused. "
        f"Auto-adjusting preference cards trims waste from {v.base('supply_waste_cost_usd')} to "
        f"{v.new('supply_waste_cost_usd')}.",
        "Pilot auto-adjusted preference cards in Orthopedics and Cardiology, with surgeon review.",
    )


def _supply_off(v: _Values) -> Narrative:
    return (
        "ERP records show almost nothing to save",
        f"The ERP only tracks pulls, not in-room waste, so it sees "
        f"{v.base('supply_waste_cost_usd')} of waste over 18 months and "
        f"{v.new('net_savings_usd')} in possible savings.",
        "Turn on point-of-care camera detection to measure opened-but-unused supplies.",
    )


def _vending(v: _Values) -> Narrative:
    shutdown_pct = v.res.scenario_metrics["regulatory_shutdown_prob_pct"].mean
    shutdowns = round(shutdown_pct / 100 * v.res.iterations)
    return (
        f"Please don't: quarterly revenue collapses from {v.base('quarterly_revenue_usd')} to "
        f"{v.new('quarterly_revenue_usd')}",
        f"Across {v.res.iterations:,} simulated timelines, regulators shut down the clinic in "
        f"{shutdowns:,} runs. Please don't. Malpractice exposure spikes to "
        f"{v.new('malpractice_exposure_usd')}.",
        "Do not install a surgical parts vending machine.",
    )


_NARRATIVES: dict[tuple[ScenarioId, bool], Callable[[_Values], Narrative]] = {
    ("or3_bottleneck", True): _or3_on,
    ("or3_bottleneck", False): _or3_off,
    ("fire_sarah", True): _sarah_on,
    ("fire_sarah", False): _sarah_off,
    ("add_staff_10pct", True): _staff_on,
    ("add_staff_10pct", False): _staff_off,
    ("cv_supply_savings", True): _supply_on,
    ("cv_supply_savings", False): _supply_off,
    ("vending_machine", True): _vending,
    ("vending_machine", False): _vending,
}


# --- Live narratives ------------------------------------------------------------------------
# Every number comes from the SimulationResult, and every direction word is chosen from it.
# A missing metric raises KeyError, which falls back to the generic narrative.

# A change of at least this share of the baseline is large enough to be called a driver.
_DRIVER_SHARE = 0.25
_PRICING_NOTE = "OR-minute pricing is assumed."
# A net dollar gain smaller than this is not worth recommending action on.
_MATERIAL_USD = 5_000.0


class _Live(_Values):
    def __init__(self, res: SimulationResult, overrides: dict | None = None):
        super().__init__(res)
        self.overrides = overrides or {}

    def rn_more(self) -> str:
        """ "10% more RNs", "2 fewer RNs": the experiment's own staffing change."""
        return _rn_change(self.overrides)[1]

    def periodic(self) -> str:
        """ "quarterly", "annual", ... for the experiment's horizon."""
        return _period(self.res.horizon_days)[1]

    def mean(self, key: str) -> float:
        return self.res.scenario_metrics[key].mean

    def trend(self, key: str) -> str:
        """ "up", "down" or "flat", where flat means both arms print the same value."""
        if self.base(key) == self.new(key):
            return "flat"
        return "up" if self.mean(key) > self.res.baseline_metrics[key].mean else "down"

    def share(self, key: str) -> float:
        """Size of the change relative to the baseline; infinite when the baseline is zero."""
        if self.trend(key) == "flat":
            return 0.0
        base = self.res.baseline_metrics[key].mean
        return abs(self.mean(key) - base) / abs(base) if base else float("inf")

    def moves(self, key: str) -> str:
        trend = self.trend(key)
        if trend == "flat":
            return f"holds at {self.base(key)}"
        if self.share(key) < _NEUTRAL_THRESHOLD:
            verb = "edges up" if trend == "up" else "edges down"
        else:
            verb = "rises" if trend == "up" else "falls"
        return f"{verb} from {self.base(key)} to {self.new(key)}"

    def sign(self, key: str) -> int:
        """Sign of an "impact versus today" metric, treating anything under $1 as zero."""
        value = self.mean(key)
        return 0 if abs(value) < 0.5 else (1 if value > 0 else -1)

    def material_gain(self, key: str) -> bool:
        return self.mean(key) >= _MATERIAL_USD

    def unsettled(self, key: str) -> bool:
        """Whether the p10 to p90 range spans zero."""
        band = self.res.scenario_metrics[key]
        return band.p10 < 0 < band.p90

    def range_note(self, key: str) -> str:
        band = self.res.scenario_metrics[key]
        if not self.unsettled(key):
            return ""
        return (
            f" The p10 to p90 range runs from {_usd(band.p10)} to {_usd(band.p90)}, so the "
            f"sign is not settled."
        )

    def period(self) -> str:
        return _period(self.res.horizon_days)[2]


def _par_target(res: SimulationResult) -> str | None:
    """The par level the engine ran, from its intervention note."""
    return next(
        (m[1] for note in res.raw_notes if (m := re.search(r"par level to (\d+)", note))), None
    )


def _par_lowered(res: SimulationResult) -> bool:
    return any(note.startswith("Intervention: lower") for note in res.raw_notes)


def _live_or3_on(v: _Live) -> Narrative:
    trend, share = v.trend("avg_delay_min"), v.share("avg_delay_min")
    runs = f"Cameras time mid-case supply runs: the average {v.moves('supply_run_min')}."
    on_time = "on_time_start_pct"
    starts = (
        f"hold at {v.base(on_time)}"
        if v.trend(on_time) == "flat"
        else f"go from {v.base(on_time)} to {v.new(on_time)}"
    )
    lowered = _par_lowered(v.res)
    detail = (
        f"With the {'lower' if lowered else 'higher'} par level, the SKU-007 stockout rate "
        f"{v.moves('sku007_stockout_rate_pct')}, average OR-3 afternoon Ortho delay "
        f"{v.moves('avg_delay_min')}, on-time starts {starts}, and overtime cost "
        f"{v.moves('overtime_cost_usd')}. {_PRICING_NOTE}"
    )
    summary = f"{runs} {detail}"
    par = _par_target(v.res)
    target = f" to {par}" if par else ""
    if lowered:
        if trend == "up" and share >= _NEUTRAL_THRESHOLD:
            return (
                f"Cutting the SKU-007 par level{target} makes OR-3 later: delay "
                f"{v.moves('avg_delay_min')}",
                summary,
                "Keep the OR-3 SKU-007 par level where it is; the inventory saved costs room time.",
            )
        return (
            f"Cutting the SKU-007 par level{target} barely changes OR-3 delay: it "
            f"{v.moves('avg_delay_min')}",
            summary,
            "A lower par level looks safe for delay on this run; check stockouts before cutting.",
        )
    if trend == "down" and share >= _NEUTRAL_THRESHOLD:
        role = "drives" if share >= _DRIVER_SHARE else "contributes to"
        return (
            f"A missing arthroscopy tray {role} OR-3 delay: fixing stock cuts it from "
            f"{v.base('avg_delay_min')} to {v.new('avg_delay_min')}",
            summary,
            f"Raise the OR-3 SKU-007 Arthroscopy Tray par level{target}.",
        )
    if trend == "down":
        effect = "barely changes OR-3 delay"
    elif trend == "up":
        effect = "does not cut OR-3 delay"
    else:
        effect = "does not change OR-3 delay"
    return (
        f"Raising the SKU-007 par level {effect}: it {v.moves('avg_delay_min')}",
        summary,
        "Do not rely on a par level change to fix OR-3 delay; look for another cause.",
    )


def _live_or3_off(v: _Live) -> Narrative:
    delay, on_time, overtime = "avg_delay_min", "on_time_start_pct", "overtime_cost_usd"
    stockout = (
        f"In the ERP inventory count, the SKU-007 stockout rate "
        f"{v.moves('sku007_stockout_rate_pct')} with the "
        f"{'lower' if _par_lowered(v.res) else 'higher'} par level; that is inventory "
        f"arithmetic, not an observed effect on cases."
    )
    if all(v.trend(key) == "flat" for key in (delay, on_time, overtime)):
        headline = (
            f"Back-office data sees OR-3 stockouts and delay ({v.base(delay)}) but cannot link them"
        )
        effect = (
            f"Without cameras, the effect of the par change on delay, on-time starts and "
            f"overtime is not modelled: the recorded values are replayed, so delay holds at "
            f"{v.base(delay)}, on-time starts at {v.base(on_time)} and overtime cost at "
            f"{v.base(overtime)}. That is a modelling assumption, not evidence that a "
            + (
                "lower par level would not hurt."
                if _par_lowered(v.res)
                else "higher par level would not help."
            )
        )
    else:
        headline = f"Back-office data cannot link OR-3 stockouts to delay, which {v.moves(delay)}"
        effect = (
            f"Delay {v.moves(delay)}, on-time starts go from {v.base(on_time)} to "
            f"{v.new(on_time)} and overtime cost {v.moves(overtime)}, but nothing in "
            f"back-office records connects these to the stockouts."
        )
    return (
        headline,
        f"{stockout} {effect} {_PRICING_NOTE}",
        "Enable OR camera telemetry to see what a lower par level does to delay before cutting it."
        if _par_lowered(v.res)
        else "Enable OR camera telemetry to find the cause of the delay before spending on a fix.",
    )


# key_employee_change -> (the change, "With ..." opener, recommendation if it loses money,
# recommendation if it gains). "leave" keeps the original wording in _live_sarah_on.
_SARAH_CHANGES: dict[str, tuple[str, str, str, str]] = {
    "replace": (
        "replacing Sarah Chen with a new RN",
        "With a new RN in Sarah Chen's place",
        "A replacement does not recover what Sarah Chen brings; cross-train RNs on her float "
        "coverage before she leaves.",
        "A replacement recovers the cost on this run; confirm who takes on her float assists.",
    ),
    "half_shifts": (
        "Sarah Chen going part-time",
        "With Sarah Chen on half her shifts",
        "Keep Sarah Chen on her current shifts; fewer shifts cost more in room time than they "
        "save.",
        "Part-time shows a net gain; confirm who covers her float assists on her days off.",
    ),
    "all_shifts": (
        "Sarah Chen working every shift",
        "With Sarah Chen on every shift",
        "More shifts for Sarah Chen do not pay off on this run; keep her current schedule.",
        "More shifts for Sarah Chen show a net gain; check the schedule is sustainable before "
        "acting.",
    ),
}


def _live_sarah_on(v: _Live) -> Narrative:
    key = "net_quarterly_impact_usd"
    change = str(v.overrides.get("key_employee_change", "leave"))
    sign = v.sign(key)
    saved = v.res.baseline_metrics["rn_payroll_usd"].mean - v.mean("rn_payroll_usd")
    other = v.mean(key) - saved  # backfill and room time: net impact beyond payroll
    slower = v.trend("turnover_min") == "up"
    cause = "slower turnover outweighs" if slower else "backfill and room time outweigh"
    if sign < 0 and saved > 0:
        verdict = f"{cause} the payroll saved"
    elif sign < 0:
        verdict = "the change costs money"
    elif sign > 0 and slower:
        verdict = "the payroll saved outweighs slower turnover"
    elif sign > 0:
        verdict = "the change gains money"
    else:
        verdict = "the change breaks even"
    effect = "take back" if other < 0 else "add"
    what, opener, if_loss, if_gain = _SARAH_CHANGES.get(
        change, ("letting Sarah Chen go", "Without Sarah Chen", "", "")
    )
    summary = (
        f"{opener}, average room turnover {v.moves('turnover_min')}. RN payroll "
        f"{v.moves('rn_payroll_usd')}, while backfill and changes in room time {effect} "
        f"{_usd(abs(other))}, for a net {v.periodic()} impact of {v.new(key)}. "
        f"{v.periodic().capitalize()} case volume {v.moves('quarterly_cases')}. "
        f"{_PRICING_NOTE}{v.range_note(key)}"
    )
    if sign < 0:
        recommendation = if_loss or (
            "Keep Sarah Chen's float coverage in place; cross-train other RNs on it before any "
            "staffing change."
        )
    elif sign > 0:
        recommendation = if_gain or (
            "The model shows a net gain; confirm who would cover Sarah Chen's float assists "
            "before acting."
        )
    else:
        recommendation = "There is no financial case for the change; keep the current coverage."
    return (
        f"Net {v.periodic()} impact of {what}: {v.new(key)}, as {verdict}",
        summary,
        recommendation,
    )


def _live_sarah_off(v: _Live) -> Narrative:
    key = "net_quarterly_impact_usd"
    looks = {1: "looks like a gain", -1: "looks like a loss", 0: "looks like break-even"}[
        v.sign(key)
    ]
    summary = (
        f"HR and payroll data put the net {v.periodic()} impact at {v.new(key)}: RN payroll "
        f"{v.moves('rn_payroll_usd')}, with backfill and room time netted against it. "
        f"{v.periodic().capitalize()} case volume {v.moves('quarterly_cases')}. "
        f"{_PRICING_NOTE} Warning: float "
        f"coverage is invisible in back-office data, so whatever this nurse contributes across "
        f"rooms is missing from the figure.{v.range_note(key)}"
    )
    change = str(v.overrides.get("key_employee_change", "leave"))
    what = f" of {_SARAH_CHANGES[change][0]}" if change in _SARAH_CHANGES else ""
    return (
        f"Net {v.periodic()} impact{what}: {v.new(key)} {looks}, but float coverage is invisible",
        summary,
        "Do not act on this estimate alone; enable OR camera telemetry to measure float "
        "coverage first.",
    )


def _live_staff_change(v: _Live) -> Narrative:
    """An RN change run without the sterile tech comparison (cuts, and losing nurses)."""
    key = "net_margin_impact_usd"
    added = _rn_added(v.overrides)
    summary = f"With {v.rn_more()}, net margin impact is {v.new(key)} and cases per day " + (
        f"{v.moves('cases_per_day')}."
    )
    if "instrument_wait_min" in v.res.scenario_metrics:
        summary += f" Instrument wait {v.moves('instrument_wait_min')}."
    summary += (
        " Booked case volume is the same in both arms, so the change shows up in payroll, "
        f"backfill on short-staffed days and room time. {_PRICING_NOTE}{v.range_note(key)}"
    )
    if not v.res.include_cv_telemetry:
        summary += " Back-office records do not show what limits the day."
    if not added:
        summary += (
            " In this model staffing does not change how cases run, so it cannot show what "
            "running leaner does to safety, delays or burnout."
        )
    sign = v.sign(key)
    if sign > 0 and not added:
        recommendation = (
            "Do not cut on this evidence alone: the saving is payroll the model can see, and "
            "it cannot see the risks of running leaner."
        )
    elif sign > 0 and v.material_gain(key) and not v.unsettled(key):
        recommendation = f"{_sentence(v.rn_more())} shows a net margin gain; pilot it first."
    elif sign > 0:
        recommendation = (
            "The gain is small or its range spans zero; do not change staffing on this evidence."
        )
    else:
        recommendation = (
            f"Do not move to {v.rn_more()}: it lowers net margin."
            if not added
            else "Do not add RNs on this evidence: it lowers net margin."
        )
    return (
        f"Net margin of {v.rn_more()}: {v.new(key)} ({_looks(v, key)})",
        summary,
        recommendation,
    )


def _live_staff_on(v: _Live) -> Narrative:
    rn, tech = "net_margin_impact_usd", "sterile_alt_net_margin_impact_usd"
    if tech not in v.res.scenario_metrics:
        return _live_staff_change(v)
    wait = "sterile_alt_instrument_wait_min"
    rn_verb = {1: "gain", -1: "lose", 0: "break even on"}[v.sign(rn)]
    rn_text = (
        f"{v.rn_more()} break even on net margin"
        if v.sign(rn) == 0
        else f"{v.rn_more()} {rn_verb} {_usd(abs(v.mean(rn)))} in net margin"
    )
    tech_text = (
        "1 sterile processing tech breaks even"
        if v.sign(tech) == 0
        else f"1 sterile processing tech {'gains' if v.sign(tech) > 0 else 'loses'} "
        f"{_usd(abs(v.mean(tech)))}"
    )
    summary = (
        f"With {v.rn_more()}, cases per day {v.moves('cases_per_day')} and instrument wait "
        f"{v.moves('instrument_wait_min')}; net margin impact is {v.new(rn)}. With 1 sterile "
        f"processing tech instead, instrument wait {v.moves(wait)}, cases per day "
        f"{v.moves('sterile_alt_cases_per_day')}, and net margin impact is {v.new(tech)}. "
        f"{_PRICING_NOTE}{v.range_note(rn)}{v.range_note(tech)}"
    )
    tech_wins = v.material_gain(tech) and v.mean(tech) > v.mean(rn)
    if tech_wins and v.unsettled(tech):
        recommendation = (
            "Do not hire yet: 1 sterile processing tech shows a net margin gain on average, but "
            "its range spans zero. Gather more evidence first."
        )
    elif tech_wins and v.trend(wait) == "down":
        recommendation = f"Hire 1 sterile processing tech instead of adding {v.rn_more()}."
    elif tech_wins:
        recommendation = (
            "The sterile tech option shows the better margin without a shorter instrument wait; "
            "verify why before hiring."
        )
    elif v.material_gain(rn) and v.unsettled(rn):
        recommendation = (
            "Do not add RNs yet: they show a net margin gain on average, but the range spans "
            "zero. Gather more evidence first."
        )
    elif v.material_gain(rn):
        recommendation = (
            "Adding RNs shows the best net margin here; pilot it before committing to the hire."
        )
    else:
        recommendation = (
            "Add neither on this evidence: neither option shows a material net margin gain."
        )
    return f"Net margin: {rn_text}; {tech_text}", summary, recommendation


def _live_staff_off(v: _Live) -> Narrative:
    key = "net_margin_impact_usd"
    if not _rn_added(v.overrides):
        return _live_staff_change(v)
    cases = v.moves("cases_per_day")
    summary = f"With {v.rn_more()}, net margin impact is {v.new(key)} and cases per day {cases}."
    if v.trend("cases_per_day") == "flat":
        summary += (
            " The chart does not move because this model keeps booked case volume the same when "
            "nurses are added. No linear gain appears, but that follows from a model "
            "assumption, not a measurement."
        )
    summary += (
        f" {_PRICING_NOTE} Back-office records do not show what limits the day.{v.range_note(key)}"
    )
    if v.sign(key) > 0:
        recommendation = (
            "Verify the real constraint with OR camera telemetry before hiring on this margin."
        )
    else:
        recommendation = (
            "Do not add RNs on this evidence; enable OR camera telemetry to find the real "
            "constraint."
        )
    daily = (
        f"unchanged at {v.base('cases_per_day')}"
        if v.trend("cases_per_day") == "flat"
        else f"at {v.new('cases_per_day')}"
    )
    return (
        f"Net margin of {v.rn_more()}: {v.new(key)}, with cases per day {daily}",
        summary,
        recommendation,
    )


def _live_supply_on(v: _Live) -> Narrative:
    key = "net_savings_usd"
    sign = v.sign(key)
    no_rollout = "Do not roll out auto-adjusted preference cards on this evidence."
    if sign > 0:
        headline = f"Net savings of {v.new(key)} over {v.period()} from camera-fed preference cards"
        if not v.material_gain(key):
            recommendation = (
                "The net savings are too small to justify a rollout of auto-adjusted preference "
                "cards on this evidence."
            )
        elif v.unsettled(key):
            recommendation = (
                "Do not roll out yet: test auto-adjusted preference cards on a small scale, "
                "because the savings range spans zero."
            )
        else:
            recommendation = "Pilot auto-adjusted preference cards, with surgeon review."
    elif sign < 0:
        headline = f"Net savings of {v.new(key)} over {v.period()}: preference cards add cost"
        recommendation = no_rollout
    else:
        headline = f"No net savings over {v.period()} from camera-fed preference cards"
        recommendation = no_rollout
    summary = (
        f"Cameras measure opened-but-unused supplies. With auto-adjusted preference cards, the "
        f"opened-but-unused rate {v.moves('opened_unused_rate_pct')} and supply waste "
        f"{v.moves('supply_waste_cost_usd')}, for net savings of {v.new(key)} over "
        f"{v.period()}.{v.range_note(key)}"
    )
    return headline, summary, recommendation


def _live_supply_off(v: _Live) -> Narrative:
    key, cost = "net_savings_usd", "supply_waste_cost_usd"
    if v.sign(key) == 0:
        headline = f"Savings over {v.period()} cannot be measured: in-room waste is not observed"
        savings = "Savings from the preference-card change cannot be measured from this data."
    else:
        headline = (
            f"Back-office data reports {v.new(key)} in net savings over {v.period()}, but "
            f"in-room waste is not observed"
        )
        savings = (
            f"The reported net savings of {v.new(key)} do not come from observing in-room "
            f"waste.{v.range_note(key)}"
        )
    summary = (
        f"In-room waste is not observed in back-office data. The cost shown is ERP rush-order "
        f"cost, which {v.moves(cost)} over {v.period()}. {savings}"
    )
    if v.trend(cost) == "flat":
        summary += (
            " The chart does not move because the preference-card change has no observed waste "
            "to act on. This does not show that there is nothing to save."
        )
    return (
        headline,
        summary,
        "Enable point-of-care camera detection to measure in-room waste before judging savings.",
    )


def _live_vending(v: _Live) -> Narrative:
    revenue, shutdown = "quarterly_revenue_usd", "regulatory_shutdown_prob_pct"
    exposure, breach = "malpractice_exposure_usd", "sterility_breach_prob_pct"
    shutdowns = round(v.mean(shutdown) / 100 * v.res.iterations)
    riskier = v.trend(shutdown) == "up"
    harmful = riskier or v.trend(revenue) == "down" or v.trend(exposure) == "up"
    plea = " Please don't." if riskier else ""
    summary = (
        f"Across {v.res.iterations:,} simulated timelines, regulators shut down the clinic in "
        f"{shutdowns:,} runs.{plea} Malpractice exposure {v.moves(exposure)}."
    )
    if v.res.include_cv_telemetry and breach in v.res.scenario_metrics:
        summary += f" Simulated camera sterility breach probability {v.moves(breach)}."
    summary += " The vending sales volume, detection and claim rates are invented."
    if v.trend(revenue) == "down" and v.share(revenue) >= 0.5:
        change = f"collapses from {v.base(revenue)} to {v.new(revenue)}"
    else:
        change = v.moves(revenue)
    revenue_text = f"{v.periodic()} revenue {change}"
    if v.trend(revenue) == "down" and v.share(revenue) >= _NEUTRAL_THRESHOLD:
        harm = revenue_text
    elif riskier:
        harm = f"regulatory shutdown probability {v.moves(shutdown)}"
    elif v.trend(exposure) == "up":
        harm = f"malpractice exposure {v.moves(exposure)}"
    else:
        harm = revenue_text
    return (
        f"Please don't: {harm}" if harmful else f"{v.periodic().capitalize()} revenue {change}",
        summary,
        "Do not install a surgical parts vending machine."
        if harmful
        else "This run shows no added harm, but its rates are invented; do not act on it.",
    )


def _sentence(text: str) -> str:
    """Capitalize only the first letter ("2 more RNs" stays, "fewer RNs" -> "Fewer RNs")."""
    return text[:1].upper() + text[1:]


def _looks(v: "_Live", key: str) -> str:
    """ "a gain", "a loss", or "negligible" for an impact below the materiality threshold."""
    if abs(v.mean(key)) < _MATERIAL_USD:
        return "negligible"
    return "a gain" if v.sign(key) > 0 else "a loss"


def _operations_change(res: SimulationResult) -> str:
    """The engine's own description of the lever, e.g. "cut same-day cancellations by 50%"."""
    for note in res.raw_notes:
        if note.startswith("Lever: "):
            return note.removeprefix("Lever: ").rstrip(".")
    raise KeyError("lever note")


def _live_operations(v: _Live) -> Narrative:
    key = "net_ops_impact_usd"
    change = _operations_change(v.res)
    lever = _operations_lever(v.overrides)
    focus = _OPERATIONS_CHART.get(lever or "", "")
    parts = []
    if focus and focus in v.res.scenario_metrics and focus != "quarterly_cases":
        name = re.sub(r" \(.*\)$", "", _label(focus, v.res, v.overrides))
        parts.append(f"{name} {v.moves(focus)}.")
    parts.append(
        f"The {v.periodic()} case count {v.moves('quarterly_cases')}, revenue "
        f"{v.moves('quarterly_revenue_usd')} and OR overtime cost "
        f"{v.moves('room_overtime_cost_usd')}, for a net {v.periodic()} financial impact of "
        f"{v.new(key)}."
    )
    parts.append(f"{_PRICING_NOTE}{v.range_note(key)}")
    if v.trend("quarterly_cases") != "flat":
        parts.append(
            "Per-case costs (supplies, implants, anesthesia) are not in the data, so this "
            "overstates the margin effect of gaining or losing cases."
        )
    blind = lever == "sterile_tech_delta" and not v.res.include_cv_telemetry
    if blind:
        parts.append(
            "Back-office data does not show instrument waits, so only the techs' wages count here."
        )
    if lever == "daily_cases_delta" and int(v.overrides[lever]) > 0:
        parts.append("This assumes the extra cases can be booked.")
    if lever == "close_room":
        parts.append("Cases the other rooms cannot fit are lost, not rebooked.")
    summary = " ".join(parts)

    sign = v.sign(key)
    if blind:
        recommendation = (
            "Enable OR camera telemetry to measure instrument waits before deciding on sterile "
            "processing staffing."
        )
    elif sign > 0 and v.material_gain(key) and not v.unsettled(key):
        recommendation = f"The model favours the change; pilot it ({change}) before committing."
    elif sign > 0:
        recommendation = (
            "The gain is small or its range spans zero; do not act on this evidence alone."
        )
    elif sign < 0:
        recommendation = f"Do not {change} on this evidence: it loses money on this run."
    else:
        recommendation = "There is no financial case for the change on this run."
    looks = _looks(v, key)
    return (
        f"Net {v.periodic()} impact if we {change}: {v.new(key)} ({looks})",
        summary,
        recommendation,
    )


_LIVE_NARRATIVES: dict[tuple[ScenarioId, bool], Callable[[_Live], Narrative]] = {
    ("operations", True): _live_operations,
    ("operations", False): _live_operations,
    ("or3_bottleneck", True): _live_or3_on,
    ("or3_bottleneck", False): _live_or3_off,
    ("fire_sarah", True): _live_sarah_on,
    ("fire_sarah", False): _live_sarah_off,
    ("add_staff_10pct", True): _live_staff_on,
    ("add_staff_10pct", False): _live_staff_off,
    ("cv_supply_savings", True): _live_supply_on,
    ("cv_supply_savings", False): _live_supply_off,
    ("vending_machine", True): _live_vending,
    ("vending_machine", False): _live_vending,
}


def _findings(res: SimulationResult) -> list[BottleneckFinding]:
    """The result's findings, never passing a camera finding through to a camera-off packet."""
    if res.include_cv_telemetry:
        return res.top_bottlenecks
    return [b for b in res.top_bottlenecks if b.source_system != "CV_SENSOR"]


def _generic_narrative(res: SimulationResult, overrides: dict | None = None) -> Narrative:
    """Fallback for results missing the metrics a narrative needs; claims only what is there."""
    key = _chart_key(res, overrides)
    if key is None:
        headline = "Simulation completed without comparable metrics"
    else:
        base, new = res.baseline_metrics[key], res.scenario_metrics[key]
        before, after = _format(base.mean, base.unit), _format(new.mean, new.unit)
        change = f"unchanged at {before}" if before == after else f"{before} to {after}"
        headline = f"{_label(key, res, overrides)}: {change}"
    findings = _findings(res)
    if findings:
        top = max(findings, key=lambda b: b.impact_score)
        summary = f"{headline}. Largest bottleneck: {top.entity}. {top.summary}"
        recommendation = f"Review the metric changes and the {top.entity} finding before acting."
    else:
        summary = f"{headline}. No bottlenecks were reported."
        recommendation = "Review the metric deltas before acting."
    return headline, summary, recommendation


def _narrate(res: SimulationResult, overrides: dict | None = None) -> Narrative:
    key = (res.scenario_id, res.include_cv_telemetry)
    try:
        if res.engine_mode == "mock":
            return _NARRATIVES[key](_Values(res))
        return _LIVE_NARRATIVES[key](_Live(res, overrides))
    except KeyError:
        return _generic_narrative(res, overrides)


def _confidence_badge(res: SimulationResult) -> str:
    scope = "camera + back-office" if res.include_cv_telemetry else "back-office only"
    return f"Data: {scope} · n={res.iterations:,} · seed {res.seed}"


def build_evidence_packet(
    question: str, res: SimulationResult, overrides: dict | None = None
) -> EvidencePacket:
    """`overrides` are the experiment's own (live wording quotes its numbers, e.g. +15% RNs)."""
    headline, summary, recommendation = _narrate(res, overrides)
    chart_title, chart_series = _chart(res, overrides)
    sources = list(BACK_OFFICE_SOURCES)
    if res.include_cv_telemetry:
        sources.append(CV_SOURCE)
    return EvidencePacket(
        scenario_id=res.scenario_id,
        question=question,
        headline=headline,
        plain_language_summary=summary,
        recommendation=recommendation,
        confidence_badge=_confidence_badge(res),
        delta_cards=_delta_cards(res, overrides),
        chart_title=chart_title,
        chart_series=chart_series,
        top_bottlenecks=_findings(res),
        audit_receipt=AuditReceipt(
            iterations=res.iterations,
            horizon_days=res.horizon_days,
            seed=res.seed,
            runtime_ms=res.runtime_ms,
            engine_mode=res.engine_mode,
            include_cv_telemetry=res.include_cv_telemetry,
            data_sources_used=sources,
        ),
    )
