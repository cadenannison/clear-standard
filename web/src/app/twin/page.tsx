"use client";

// Chat UI for the clinic twin. Inputs come straight from the frozen contract and
// the 2026-12-02 kickoff: a question (routed to one of 5 hard-coded scenarios),
// the OR Camera Sensors toggle (include_cv_telemetry) and the number of simulated
// runs (iterations, 100..1,000,000). Output: one EvidencePacket per question.
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { EvidencePacket, ScenarioId } from "@/contracts/types";
import { API_BASE, getHealth, getScenarios, simulate, type Health, type Scenario, type Source } from "@/lib/api";
import { routeQuestion, SCENARIO_LABEL } from "@/lib/router";
import { Evidence } from "@/components/Evidence";
import { TwinLoader } from "@/components/TwinLoader";

const STEPS = ["Querying 5 clinic feeds", "Calibrating twin", "Simulating {n} shifts", "Verifying evidence receipt"];
const FEEDS = [
  { id: "cv", name: "OR cameras", cv: true },
  { id: "ehr", name: "EHR case log" },
  { id: "hr", name: "HR system" },
  { id: "staff", name: "Staff scheduling" },
  { id: "supply", name: "Supply chain" },
];
const ITERATIONS = [1_000, 10_000, 100_000, 1_000_000];
const STEP_MS = 650;
// Optional link back to a host site (e.g. the Daentra overview when built into it).
const HOME_URL = process.env.NEXT_PUBLIC_HOME_URL || "";

type Turn =
  | { kind: "user"; id: number; text: string }
  | { kind: "note"; id: number; text: string }
  | { kind: "run"; id: number; scenario: ScenarioId; cv: boolean; iterations: number; step: number; packet?: EvidencePacket; source?: Source; error?: string };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export default function TwinPage() {
  // useSearchParams needs a Suspense boundary in a static export.
  return (
    <Suspense fallback={null}>
      <Twin />
    </Suspense>
  );
}

function Twin() {
  const params = useSearchParams();
  const autoRan = useRef(false);
  const [health, setHealth] = useState<Health | null>(null);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [cv, setCv] = useState(true);
  const [iterations, setIterations] = useState(10_000);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const nextId = useRef(1);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    getHealth().then(setHealth);
    getScenarios().then((r) => setScenarios(r.scenarios));
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);
  // Arriving from Daentra Live with ?q=<scenario_id>: run that question straight away.
  useEffect(() => {
    const q = params.get("q");
    if (!q || autoRan.current || !scenarios.length) return;
    const sc = scenarios.find((x) => x.scenario_id === q);
    if (!sc) return;
    autoRan.current = true;
    run(sc.scenario_id, sc.question);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, scenarios]);

  const update = (id: number, patch: Partial<Extract<Turn, { kind: "run" }>>) =>
    setTurns((ts) => ts.map((t) => (t.id === id && t.kind === "run" ? { ...t, ...patch } : t)));

  async function run(scenario: ScenarioId, question: string, cvOn = cv) {
    if (busy) return;
    setBusy(true);
    const uid = nextId.current++;
    const rid = nextId.current++;
    setTurns((ts) => [...ts, { kind: "user", id: uid, text: question }, { kind: "run", id: rid, scenario, cv: cvOn, iterations, step: 0 }]);
    const call = simulate({ scenario_id: scenario, include_cv_telemetry: cvOn, iterations });
    // The ticker is the "running simulation..." moment; the last step waits for the API.
    for (let s = 1; s < STEPS.length; s++) {
      await sleep(STEP_MS);
      update(rid, { step: s });
    }
    const out = await call;
    update(rid, { step: STEPS.length }); // all steps ticked, counter lands on the total
    await sleep(STEP_MS);
    update(rid, { packet: out.packet, source: out.source, error: out.error });
    setBusy(false);
  }

  function ask(e: React.FormEvent) {
    e.preventDefault();
    const q = text.trim();
    if (!q) return;
    const id = routeQuestion(q);
    setText("");
    if (!id) {
      const nid = nextId.current++;
      setTurns((ts) => [
        ...ts,
        { kind: "user", id: nextId.current++, text: q },
        { kind: "note", id: nid, text: "The demo twin answers five experiments today. Try one of the suggested questions, or ask about OR-3 delays, staffing, a departing employee, supply reordering, or the vending machine." },
      ]);
      return;
    }
    run(id, q);
  }

  const lastRun = [...turns].reverse().find((t): t is Extract<Turn, { kind: "run" }> => t.kind === "run" && !!t.packet);
  const status =
    health == null ? "Connecting…" : health.source === "api" ? `Live API · ${health.sim_mode} engine` : "Offline · recorded results";

  return (
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="mark" aria-hidden="true"><i /><i /><i /><i /></span>
          Daentra <span className="muted">Digital Twin</span>
          <span className="new-badge">New</span>
        </div>
        <div className="top-right">
          <Link className="home-link" href="/live/">← Daentra Live</Link>
          {HOME_URL && (
            <a className="home-link" href={HOME_URL}>Overview</a>
          )}
          <span className={`status ${health?.source === "api" ? "ok" : "off"}`} title={health?.error ? `${API_BASE}: ${health.error}` : API_BASE}>
            <i /> {status}
          </span>
        </div>
      </header>

      <div className="layout">
        <aside className="side">
          <section>
            <h2>OR camera sensors</h2>
            <button type="button" className={`toggle ${cv ? "on" : ""}`} aria-pressed={cv} onClick={() => setCv((v) => !v)}>
              <span className="knob" />
              <span>{cv ? "ON" : "OFF"}</span>
            </button>
            <p className="hint">{cv ? "Twin sees what the cameras see in the OR." : "Back-office data only. Watch what the twin misses."}</p>
          </section>
          <section>
            <h2>Clinic feeds</h2>
            <ul className="feeds">
              {FEEDS.map((f) => (
                <li key={f.id} className={f.cv && !cv ? "dim" : ""}>
                  <i /> {f.name}
                </li>
              ))}
            </ul>
          </section>
          <section>
            <h2>Simulated shifts</h2>
            <div className="seg" role="group" aria-label="Number of simulated runs">
              {ITERATIONS.map((n) => (
                <button key={n} type="button" aria-pressed={iterations === n} onClick={() => setIterations(n)}>
                  {n >= 1_000_000 ? "1M" : `${n / 1000}K`}
                </button>
              ))}
            </div>
          </section>
          {lastRun && (
            <section>
              <h2>Compare</h2>
              <button type="button" className="btn ghost" disabled={busy} onClick={() => run(lastRun.scenario, `Same question with OR cameras ${lastRun.cv ? "OFF" : "ON"}`, !lastRun.cv)}>
                Re-run with cameras {lastRun.cv ? "OFF" : "ON"}
              </button>
            </section>
          )}
        </aside>

        <main className="chat">
          {turns.length === 0 && (
            <div className="empty">
              <h1>Ask the twin anything.</h1>
              <p>Every answer is backed by thousands of simulated shifts of this clinic, not a guess.</p>
            </div>
          )}
          <div className="thread">
            {turns.map((t) =>
              t.kind === "user" ? (
                <div className="msg user" key={t.id}>{t.text}</div>
              ) : t.kind === "note" ? (
                <div className="msg note" key={t.id}>{t.text}</div>
              ) : (
                <div className="msg twin" key={t.id}>
                  {!t.packet && <TwinLoader steps={STEPS} step={t.step} iterations={t.iterations} />}
                  {t.packet && <Evidence packet={t.packet} source={t.source ?? "api"} />}
                </div>
              ),
            )}
            <div ref={endRef} />
          </div>

          <div className="composer">
            <div className="chips">
              {(scenarios.length ? scenarios : []).map((s) => (
                <button key={s.scenario_id} type="button" className="chip" disabled={busy} onClick={() => run(s.scenario_id, s.question)} title={s.question}>
                  {SCENARIO_LABEL[s.scenario_id] ?? s.scenario_id}
                </button>
              ))}
            </div>
            <form onSubmit={ask}>
              <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about delays, staffing, supplies…" aria-label="Ask the twin" disabled={busy} />
              <button className="btn" type="submit" disabled={busy || !text.trim()}>Run experiment</button>
            </form>
          </div>
        </main>
      </div>
    </div>
  );
}
