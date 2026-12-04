// The UI's only door to the backend: the orchestrator (POST /api/simulate).
// It never imports the engine. If the API is unreachable, or fixtures are forced,
// it serves recorded Evidence Packets so the demo never blanks.
import type { AskRequest, AskResponse, EvidencePacket, ScenarioId, SimulateRequest } from "@/contracts/types";
import scenariosFixture from "@/fixtures/scenarios.json";

export const API_BASE = (process.env.NEXT_PUBLIC_API_BASE || "http://127.0.0.1:8000").replace(/\/$/, "");
const FORCE_FIXTURES = process.env.NEXT_PUBLIC_USE_FIXTURES === "1";
// Health and scenario lookups fail fast; a large live simulation can take much longer.
const LOOKUP_TIMEOUT_MS = 5_000;
const SIMULATE_TIMEOUT_MS = 60_000;
// /api/ask = Claude picks a preset (a few seconds), then the same simulation.
const ASK_TIMEOUT_MS = 90_000;
// Mirrors the orchestrator's default live-mode cap (LIVE_MAX_ITERATIONS).
export const LIVE_MAX_ITERATIONS = 100_000;

/** The number of simulation runs the API will actually execute for a request. */
export function effectiveIterations(requested: number, mode?: Health["sim_mode"]): number {
  return mode === "live" ? Math.min(requested, LIVE_MAX_ITERATIONS) : requested;
}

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

async function getJson<T>(path: string, timeoutMs: number, init?: RequestInit): Promise<T> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE}${path}`, { ...init, signal: ctl.signal });
    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`${res.status} ${res.statusText}${detail ? `: ${detail.slice(0, 200)}` : ""}`);
    }
    return (await res.json()) as T;
  } catch (e) {
    if (ctl.signal.aborted) throw new Error(`no response within ${timeoutMs / 1000} s`);
    throw e;
  } finally {
    clearTimeout(timer);
  }
}

export async function getHealth(): Promise<Health> {
  if (FORCE_FIXTURES) return { source: "fixtures", sim_mode: "offline" };
  try {
    const h = await getJson<{ sim_mode: "mock" | "live"; baseline_source: string }>("/api/health", LOOKUP_TIMEOUT_MS);
    return { source: "api", sim_mode: h.sim_mode, baseline_source: h.baseline_source };
  } catch (e) {
    return { source: "fixtures", sim_mode: "offline", error: (e as Error).message };
  }
}

export async function getScenarios(): Promise<{ scenarios: Scenario[]; source: Source }> {
  if (!FORCE_FIXTURES) {
    try {
      return { scenarios: await getJson<Scenario[]>("/api/scenarios", LOOKUP_TIMEOUT_MS), source: "api" };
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
  error?: string; // why a recording is shown instead of a fresh run
}

export async function simulate(req: SimulateRequest): Promise<SimulateOutcome> {
  if (!FORCE_FIXTURES) {
    try {
      const packet = await getJson<EvidencePacket>("/api/simulate", SIMULATE_TIMEOUT_MS, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(req),
      });
      return { packet, source: "api" };
    } catch (e) {
      return { packet: await fixturePacket(req), source: "fixtures", error: (e as Error).message };
    }
  }
  return { packet: await fixturePacket(req), source: "fixtures", error: "recorded results are forced (NEXT_PUBLIC_USE_FIXTURES=1)" };
}

/**
 * Free text -> the orchestrator's Claude router -> one preset experiment -> Evidence Packet.
 * Returns null when the API is unreachable or recordings are forced; the caller then uses the
 * local keyword router (src/lib/router.ts) and recorded packets instead.
 */
export async function ask(req: AskRequest): Promise<AskResponse | null> {
  if (FORCE_FIXTURES) return null;
  try {
    return await getJson<AskResponse>("/api/ask", ASK_TIMEOUT_MS, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(req),
    });
  } catch {
    return null;
  }
}
