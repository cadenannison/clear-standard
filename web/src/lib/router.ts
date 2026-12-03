// Free-text question -> one of the five hard-coded demo scenarios.
// Kickoff decision (2026-12-02): "hard-code 5-10 example questions" instead of an
// LLM experiment designer. This keyword router stands in for that until the
// orchestrator accepts free text. Returns null when nothing matches.
import type { ScenarioId } from "@/contracts/types";

const RULES: { id: ScenarioId; words: RegExp[] }[] = [
  { id: "vending_machine", words: [/vending/i, /sell.*(part|suppl)/i, /lobby/i] },
  { id: "fire_sarah", words: [/sarah/i, /emp-014/i, /let .* go/i, /fire[ds]?\b/i, /laid off|quit|resign/i] },
  { id: "add_staff_10pct", words: [/10\s*%|ten percent/i, /more (staff|nurses)|add(ing)? (staff|nurses)|increase .*staff/i, /hire|hiring/i] },
  { id: "cv_supply_savings", words: [/18 months|eighteen/i, /preference card/i, /reorder|par level|inventory|supply (cost|waste|spend)/i, /camera.*suppl|telemetry.*suppl/i] },
  { id: "or3_bottleneck", words: [/or-?3/i, /late|delay|running behind|bottleneck/i, /ortho/i, /past (three|3) months|gone well/i] },
];

export function routeQuestion(text: string): ScenarioId | null {
  let best: { id: ScenarioId; score: number } | null = null;
  for (const r of RULES) {
    const score = r.words.reduce((n, w) => n + (w.test(text) ? 1 : 0), 0);
    if (score > 0 && (!best || score > best.score)) best = { id: r.id, score };
  }
  return best?.id ?? null;
}

/** Short chip labels for the five scenarios. */
export const SCENARIO_LABEL: Record<ScenarioId, string> = {
  or3_bottleneck: "Why is OR-3 running late?",
  fire_sarah: "Impact of losing Sarah Chen",
  add_staff_10pct: "+10% OR nursing staff",
  cv_supply_savings: "Cameras tune supply orders (18 mo)",
  vending_machine: "Lobby vending machine 🙃",
};
