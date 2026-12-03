"""Turns a SimulationResult into an EvidencePacket.

Narration is deterministic and needs no LLM API key.
"""

from collections.abc import Callable

from contracts.schemas import (
    AuditReceipt,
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
}

PRIMARY_METRIC: dict[ScenarioId, str] = {
    "or3_bottleneck": "avg_delay_min",
    "fire_sarah": "quarterly_cases",
    "add_staff_10pct": "cases_per_day",
    "cv_supply_savings": "supply_waste_cost_usd",
    "vending_machine": "quarterly_revenue_usd",
}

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
    return f"{_number(value)} {unit}"


def _format_delta(base: float, new: float, unit: str) -> str:
    delta = round(new - base, 4)
    if delta == 0:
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


def _label(key: str) -> str:
    return METRIC_CATALOG[key][0] if key in METRIC_CATALOG else key.replace("_", " ").title()


def _delta_cards(res: SimulationResult) -> list[DeltaCard]:
    cards = []
    for key, base in res.baseline_metrics.items():
        new = res.scenario_metrics.get(key)
        if new is None:
            continue
        cards.append(
            DeltaCard(
                label=_label(key),
                baseline_value=_format(base.mean, base.unit),
                scenario_value=_format(new.mean, new.unit),
                delta_display=_format_delta(base.mean, new.mean, base.unit),
                sentiment=_sentiment(key, base.mean, new.mean),
            )
        )
    return cards


def _chart_key(res: SimulationResult) -> str | None:
    shared = [k for k in res.baseline_metrics if k in res.scenario_metrics]
    preferred = PRIMARY_METRIC[res.scenario_id]
    if preferred in shared:
        return preferred
    return next((k for k in shared if res.baseline_metrics[k].p50 != 0), None)


def _chart(res: SimulationResult) -> tuple[str, list[ChartPoint]]:
    key = _chart_key(res)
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

    title = f"{_label(key)}: p10 / p50 / p90 (% of baseline median)"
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


def _generic_narrative(res: SimulationResult) -> Narrative:
    """Claims only what the result contains, so live output is never narrated from a script."""
    key = _chart_key(res)
    if key is None:
        headline = "Simulation completed without comparable metrics"
    else:
        base, new = res.baseline_metrics[key], res.scenario_metrics[key]
        headline = (
            f"{_label(key)}: {_format(base.mean, base.unit)} to {_format(new.mean, new.unit)}"
        )
    if res.top_bottlenecks:
        top = max(res.top_bottlenecks, key=lambda b: b.impact_score)
        summary = f"{headline}. Largest bottleneck: {top.entity}. {top.summary}"
        recommendation = f"Investigate {top.entity} first."
    else:
        summary = f"{headline}. No bottlenecks were reported."
        recommendation = "Review the metric deltas before acting."
    return headline, summary, recommendation


def _narrate(res: SimulationResult) -> Narrative:
    if res.engine_mode == "mock":
        script = _NARRATIVES[(res.scenario_id, res.include_cv_telemetry)]
        try:
            return script(_Values(res))
        except KeyError:
            return _generic_narrative(res)
    return _generic_narrative(res)


def _confidence_badge(res: SimulationResult) -> str:
    level = "High confidence" if res.include_cv_telemetry else "Limited confidence"
    scope = "camera + back-office" if res.include_cv_telemetry else "back-office only"
    return f"{level} · {scope} · n={res.iterations:,} · seed {res.seed}"


def build_evidence_packet(question: str, res: SimulationResult) -> EvidencePacket:
    headline, summary, recommendation = _narrate(res)
    chart_title, chart_series = _chart(res)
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
        delta_cards=_delta_cards(res),
        chart_title=chart_title,
        chart_series=chart_series,
        top_bottlenecks=res.top_bottlenecks,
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
