// The UI's only door to the backend: the orchestrator (POST /api/simulate).
// It never imports the engine. If the API is unreachable, or fixtures are forced,
// it serves Evidence Packets recorded from the mock API so the demo never blanks.
import type { EvidencePacket, ScenarioId, SimulateRequest } from "@/contracts/types";
import scenariosFixture from "@/fixtures/scenarios.json";

export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:8000").replace(/\/$/, "");
const FORCE_FIXTURES = process.env.NEXT_PUBLIC_USE_FIXTURES === "1";

export interface Scenario {
  scenario_id: ScenarioId;
  question: string;
  horizon_days: number;
  overrides: Record<string, unknown>;
}

export type Source = "api" | "fixtures";
export interface Health {
  source: Source;
  sim_mode: "mock" | "live" | "offline";
  baseline_source?: string;
  error?: string;
}

async function getJson<T>(path: string, init?: RequestInit, timeoutMs = 20000): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, { ...init, signal: ctl.signal });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`${res.status} ${res.statusText}${detail ? `: ${detail.slice(0, 200)}` : ""}`);
    }
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function getHealth(): Promise<Health> {
  if (FORCE_FIXTURES) return { source: "fixtures", sim_mode: "offline" };
  try {
    const h = await getJson<{ sim_mode: "mock" | "live"; baseline_source: string }>("/api/health", undefined, 5000);
    return { source: "api", sim_mode: h.sim_mode, baseline_source: h.baseline_source };
  } catch (e) {
    return { source: "fixtures", sim_mode: "offline", error: (e as Error).message };
  }
}

export async function getScenarios(): Promise<{ scenarios: Scenario[]; source: Source }> {
  if (!FORCE_FIXTURES) {
    try {
      return { scenarios: await getJson<Scenario[]>("/api/scenarios", undefined, 5000), source: "api" };
    } catch {
      /* fall through to fixtures */
    }
  }
  return { scenarios: scenariosFixture as Scenario[], source: "fixtures" };
}

async function fixturePacket(req: SimulateRequest): Promise<EvidencePacket> {
  const cv = req.include_cv_telemetry ?? true;
  const mod = await import(`@/fixtures/${req.scenario_id}-${cv}.json`);
  return mod.default as EvidencePacket;
}

export interface SimulateOutcome {
  packet: EvidencePacket;
  source: Source;
  error?: string;
}

export async function simulate(req: SimulateRequest): Promise<SimulateOutcome> {
  if (!FORCE_FIXTURES) {
    try {
      const packet = await getJson<EvidencePacket>("/api/simulate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
      });
      return { packet, source: "api" };
    } catch (e) {
      return { packet: await fixturePacket(req), source: "fixtures", error: (e as Error).message };
    }
  }
  return { packet: await fixturePacket(req), source: "fixtures" };
}
