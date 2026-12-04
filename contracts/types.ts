// Mirrors contracts/schemas.py. Change both together.

export type ScenarioId =
  | "or3_bottleneck"
  | "fire_sarah"
  | "add_staff_10pct"
  | "cv_supply_savings"
  | "vending_machine"
  // Live only: one operations lever per experiment (see engine/translators.py).
  | "operations";

export interface SimulateRequest {
  scenario_id: ScenarioId;
  include_cv_telemetry?: boolean; // default true
  iterations?: number; // default 10000, range 100..1000000
}

export interface BottleneckFinding {
  source_system: "CV_SENSOR" | "EHR" | "HR" | "STAFFING" | "SUPPLY_CHAIN";
  entity: string;
  impact_score: number; // 0..1
  summary: string;
}

export interface DeltaCard {
  label: string;
  baseline_value: string;
  scenario_value: string;
  delta_display: string;
  sentiment: "positive" | "negative" | "neutral";
}

export interface ChartPoint {
  bucket: string;
  baseline_pct: number;
  scenario_pct: number;
}

export interface AuditReceipt {
  iterations: number;
  horizon_days: number;
  seed: number;
  runtime_ms: number;
  engine_mode: "mock" | "live";
  include_cv_telemetry: boolean;
  data_sources_used: string[];
}

export interface EvidencePacket {
  scenario_id: ScenarioId;
  question: string;
  headline: string;
  plain_language_summary: string;
  recommendation: string;
  confidence_badge: string;
  delta_cards: DeltaCard[];
  chart_title: string;
  chart_series: ChartPoint[];
  top_bottlenecks: BottleneckFinding[];
  audit_receipt: AuditReceipt;
}

// --- Free-text chat (additive, 2026-12-04) ---

export interface ExperimentPreset {
  experiment_id: string;
  scenario_id: ScenarioId;
  title: string;
  question: string;
  horizon_days: number; // 7..540
  overrides: Record<string, unknown>;
  live_only: boolean; // true: needs SIM_MODE=live
}

export interface AskRequest {
  question?: string; // free text, max 2000 chars
  include_cv_telemetry?: boolean; // default true
  iterations?: number; // default 10000, range 100..1000000
  experiment_id?: string | null; // run this preset directly, skipping the router
}

export interface AskResponse {
  matched: boolean;
  router: "claude" | "preset" | "unavailable";
  message: string; // how the preset differs from the question, or why nothing matched
  experiment: ExperimentPreset | null;
  suggestions: ExperimentPreset[];
  packet: EvidencePacket | null;
}
