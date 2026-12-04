// Free-text question -> one of the five hard-coded demo scenarios, or null.
// Kickoff decision (2026-12-02): "hard-code 5-10 example questions" instead of an
// LLM experiment designer. This router stands in for that until the orchestrator
// accepts free text.
//
// Each scenario is one fixed experiment, so answering a different question with
// it is worse than not answering. A scenario matches only when all of these hold:
//   1. the question names what the experiment is about AND what happens to it
//      (a single keyword such as "late" or "fire" is never enough);
//   2. it does not name something the experiment does not model (another person,
//      role, room, percentage, ...);
//   3. if it proposes an action ("should we X", "what if we X"), X is an action
//      that experiment covers.
import type { ScenarioId } from "@/contracts/types";

interface Rule {
  id: ScenarioId;
  about: (q: string) => boolean;
  excludes?: RegExp[];
  actions: RegExp;
}

const has = (q: string, ...all: RegExp[]) => all.every((re) => re.test(q));

// Changes and topics that none of the five experiments model.
const UNMODELED: RegExp[] = [
  /\b(weekend|saturday|sunday|holiday|overnight|night shift)s?\b/,
  /\b(open(ing)?|build(ing)?|clos(e|ing)) (a|an|another|the|new|more|one|two|second|third|fourth|fifth|sixth)\b/,
  /\b(salar(y|ies)|wages?|bonus(es)?|pay (raise|cut)s?|price[ds]?|pricing|billing|claims|parking)\b/,
];

const OTHER_ROLES = /\b(surgeons?|an(a)?esth\w*|doctors?|physicians?|scrub tech\w*|coordinators?|receptionists?|managers?|janitors?)\b/;
// Any operating room other than OR-3.
const OTHER_ROOM = /\b(or-|operating room #? ?|room #? ?|theat(re|er) #? ?)(?!(3|three)\b)(\d+|one|two|four|five|six)\b|\bor(?!3\b)\d+\b/;

// "SARAH" stands for the one employee the departure experiment models.
const SARAH_LEAVES: RegExp[] = [
  /\b(fir(e|es|ed|ing)|terminat\w*|dismiss\w*|los(e|es|ing|t)|remov(e|es|ed|ing)|without|replac(e|es|ed|ing)|la(y|ys|id|ying) off) (our |the |nurse |rn )*SARAH\b/,
  /\blet(s|ting)? (our |the |nurse |rn )*SARAH go\b(?! (home|early|on|to)\b)/,
  /\b(let(ting)? go of|departure of|resignation of|loss of|exit of) SARAH\b/,
  /\bSARAH('s)? (departure|resignation|exit|termination)\b/,
  /\bSARAH( (just|has|had|is|was|gets|got|been|being|will|would|might|may|decides|decided|to|going|about|suddenly))* (quit\w*|resign\w*|retir\w*|leav(es|e|ing)|left|gone|fired|terminated|laid off|let go|no longer|(gave|gives|put in|puts in|handed in) (her )?(notice|resignation))\b(?! (early|for lunch|the room))/,
];

const SUPPLY = /\b(suppl(y|ies)|consumables?|inventory|reorder\w*|par levels?|preference cards?|waste[ds]?)\b/;
const CAMERA = /\b(cameras?|telemetry|computer vision|cv|sensors?)\b/;

const RULES: Rule[] = [
  {
    id: "vending_machine",
    about: (q) => /\bvending\b/.test(q) || has(q, /\b(sell\w*|sold)\b/, /\b(parts?|implants?|instruments?|surgical suppl\w*)\b/, /\b(patients?|lobby)\b/),
    excludes: [/\b(snacks?|drinks?|coffee|soda|food|candy)\b/],
    actions: /^(sell|sold|install|put|add|plac|buy|bought|get|got|set|had|have|use)/,
  },
  {
    id: "fire_sarah",
    about: (q) => SARAH_LEAVES.some((re) => re.test(q)),
    excludes: [OTHER_ROLES],
    actions: /^(let|fir|los|remov|terminat|dismiss|lay|laid|replac|do|did|cover|handle)/,
  },
  {
    id: "add_staff_10pct",
    about: (q) =>
      has(q, /\b(nurs(e|es|ing)|rns?|circulators?|staff(ing)?|sterile (processing )?tech\w*)\b/) &&
      has(q, /\b(increas\w*|add(s|ed|ing)?|hir(e|es|ed|ing)|more|extra|additional|boost\w*|expand\w*|grow\w*)\b|\+ ?\d/),
    excludes: [
      OTHER_ROLES,
      /\b(?!10 ?(%|percent))\d+(\.\d+)? ?(%|percent)/,
      /\b(five|fifteen|twenty|thirty|forty|fifty) percent\b/,
      /\b(decreas\w*|reduc\w*|cut(s|ting)?|fewer|less|fir(e|ed|ing)|lay(ing)? off)\b/,
    ],
    actions: /^(increas|add|hir|bring|brought|expand|boost|grow|grew|staff|rais|had|have|get|got|onboard|recruit)/,
  },
  {
    id: "cv_supply_savings",
    about: (q) =>
      has(q, CAMERA, SUPPLY) ||
      /\bpreference cards?\b/.test(q) ||
      has(q, /\bauto(matic\w*|mat(e|ed|ing|ion))?\b/, SUPPLY) ||
      has(q, /\b(suppl(y|ies)|consumables?)\b/, /\b(waste[ds]?|savings?|save|costs?|spend(ing)?)\b/),
    actions: /^(let|use|allow|auto|adjust|tun|reduc|cut|sav|lower|updat|turn|appl|enabl|track|stop|had|have)/,
  },
  {
    id: "or3_bottleneck",
    about: (q) =>
      has(q, /\bor[ -]?3\b|\b(operating )?room (3|three)\b|\borthop(a)?edic\w*|\bortho\b|\bafternoons?\b/, /\b(late|lateness|delay\w*|behind|bottleneck\w*|overrun\w*|running (over|long)|slow\w*|on[ -]time|backed up)\b/) ||
      has(q, /\bpast (three|3) months\b/, /\b(late|delay\w*|gone (well|wrong)|went (well|wrong))\b/),
    excludes: [OTHER_ROOM],
    actions: /^(fix|reduc|solv|stop|cut|address|prevent|rais|increas|stock|look|investigat|understand|improv|get|got|keep|avoid|eliminat|speed|shorten|do|see|know|find|had|have)/,
  },
];

function normalize(text: string): string {
  const raw = text.replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
  // A different surname means a different person ("Sarah Connor").
  const named = raw.replace(/\b[Ss]arah (?!Chen\b)(?=[A-Z][a-z])(?!(Quit|Resign|Leav|Left|Go|Just|Has|Is|Was|Fired|Retir))/g, "someone ");
  return named
    .toLowerCase()
    .replace(/ ?\(emp-014\)/g, "")
    .replace(/\bsarah( chen)?\b|\bemp-014\b/g, "SARAH");
}

/** Verbs the asker proposes to do: "should we open ...", "what if we fire ...". */
function proposedActions(q: string): string[] {
  const re = /\b(?:(?:should|could|can|shall) we|if we) (?:(?:just|also|only|actually|now|really|simply|ever|were to|decide[ds]? to|start(?:ed)?|try to|tried to|want(?:ed)? to|need(?:ed)? to) )*([a-z]+)/g;
  return Array.from(q.matchAll(re), (m) => m[1]);
}

export function routeQuestion(text: string): ScenarioId | null {
  const q = normalize(text);
  if (UNMODELED.some((re) => re.test(q))) return null;
  const proposed = proposedActions(q);
  const rule = RULES.find(
    (r) => r.about(q) && !r.excludes?.some((re) => re.test(q)) && proposed.every((verb) => r.actions.test(verb)),
  );
  return rule?.id ?? null;
}

/** Short chip labels for the five scenarios. */
export const SCENARIO_LABEL: Record<ScenarioId, string> = {
  or3_bottleneck: "Why is OR-3 running late?",
  fire_sarah: "Impact of losing Sarah Chen",
  add_staff_10pct: "+10% OR nursing staff",
  cv_supply_savings: "Cameras tune supply orders (18 mo)",
  vending_machine: "Lobby vending machine 🙃",
};
