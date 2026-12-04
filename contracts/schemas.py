"""The cross-lane contracts. Mirror any change in contracts/types.ts."""

from typing import Any, Literal

from pydantic import BaseModel, Field

ScenarioId = Literal[
    "or3_bottleneck",
    "fire_sarah",
    "add_staff_10pct",
    "cv_supply_savings",
    "vending_machine",
    # Live only: one operations lever per experiment (see engine/translators.py).
    "operations",
]


class DistributionParam(BaseModel):
    dist: Literal["normal", "lognormal", "gamma", "bernoulli", "empirical"]
    mean: float
    std: float = 0.0
    p50: float | None = None
    p90: float | None = None


class TwinBaseline(BaseModel):
    clinic_name: str = "Provo Surgical Center (Demo Twin)"
    window_days: int = 90
    or_rooms: int = 4
    operating_hours_per_day: float = 12.0
    distributions: dict[str, DistributionParam]
    probabilities: dict[str, float]
    resources: dict[str, int]
    economics: dict[str, float]
    cv_hidden_signals: dict[str, Any] = Field(default_factory=dict)


class SimulateRequest(BaseModel):
    scenario_id: ScenarioId
    include_cv_telemetry: bool = True
    iterations: int = Field(default=10_000, ge=100, le=1_000_000)


class ExperimentSpec(BaseModel):
    scenario_id: ScenarioId
    question: str
    include_cv_telemetry: bool = True
    iterations: int = Field(default=10_000, ge=100, le=1_000_000)
    horizon_days: int = Field(default=90, ge=7, le=540)
    seed: int = 42
    overrides: dict[str, Any] = Field(default_factory=dict)


class MetricBand(BaseModel):
    mean: float
    p10: float
    p50: float
    p90: float
    unit: str


class BottleneckFinding(BaseModel):
    source_system: Literal["CV_SENSOR", "EHR", "HR", "STAFFING", "SUPPLY_CHAIN"]
    entity: str
    impact_score: float = Field(ge=0.0, le=1.0)
    summary: str


class SimulationResult(BaseModel):
    scenario_id: ScenarioId
    engine_mode: Literal["mock", "live"]
    include_cv_telemetry: bool
    iterations: int
    horizon_days: int
    seed: int
    runtime_ms: int
    baseline_metrics: dict[str, MetricBand]
    scenario_metrics: dict[str, MetricBand]
    top_bottlenecks: list[BottleneckFinding]
    raw_notes: list[str] = Field(default_factory=list)


class DeltaCard(BaseModel):
    label: str
    baseline_value: str
    scenario_value: str
    delta_display: str
    sentiment: Literal["positive", "negative", "neutral"]


class ChartPoint(BaseModel):
    bucket: str
    baseline_pct: float
    scenario_pct: float


class AuditReceipt(BaseModel):
    iterations: int
    horizon_days: int
    seed: int
    runtime_ms: int
    engine_mode: Literal["mock", "live"]
    include_cv_telemetry: bool
    data_sources_used: list[str]


class EvidencePacket(BaseModel):
    scenario_id: ScenarioId
    question: str
    headline: str
    plain_language_summary: str
    recommendation: str
    confidence_badge: str
    delta_cards: list[DeltaCard]
    chart_title: str
    chart_series: list[ChartPoint]
    top_bottlenecks: list[BottleneckFinding]
    audit_receipt: AuditReceipt


# --- Free-text chat (additive, 2026-12-04) ---------------------------------------------------


class ExperimentPreset(BaseModel):
    """One hard-coded experiment the chat can run: a base scenario plus fixed overrides."""

    experiment_id: str
    scenario_id: ScenarioId
    title: str
    question: str
    horizon_days: int = Field(ge=7, le=540)
    overrides: dict[str, Any] = Field(default_factory=dict)
    live_only: bool = False


class AskRequest(BaseModel):
    question: str = Field(default="", max_length=2000)
    include_cv_telemetry: bool = True
    iterations: int = Field(default=10_000, ge=100, le=1_000_000)
    # Run this preset directly and skip the router (suggestion chips).
    experiment_id: str | None = None


class AskResponse(BaseModel):
    matched: bool
    # "claude": routed by the LLM; "preset": experiment_id given; "unavailable": no LLM to route
    router: Literal["claude", "preset", "unavailable"]
    # How the preset differs from what was asked, or why nothing matched.
    message: str = ""
    experiment: ExperimentPreset | None = None
    suggestions: list[ExperimentPreset] = Field(default_factory=list)
    packet: EvidencePacket | None = None
