"use client";

// Chat UI for the clinic twin. Inputs come straight from the frozen contract and
// the 2026-12-02 kickoff: a question (routed to one of 5 hard-coded scenarios),
// the OR Camera Sensors toggle (include_cv_telemetry) and the number of simulated
// runs (iterations, 100..1,000,000). Output: one EvidencePacket per question.
import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { EvidencePacket, ScenarioId } from "@/contracts/types";
import { API_BASE, effectiveIterations, getHealth, LIVE_MAX_ITERATIONS, getScenarios, simulate, type Health, type Scenario, type Source } from "@/lib/api";
import { routeQuestion, SCENARIO_LABEL } from "@/lib/router";
import { Evidence } from "@/components/Evidence";
import { TwinLoader } from "@/components/TwinLoader";

const STEPS = ["Loading calibrated clinic baseline", "Running {n} simulations", "Verifying evidence receipt"];
const FEEDS = [
  { id: "cv", name: "OR cameras", cv: true },
  { id: "ehr", name: "EHR case log" },
  { id: "hr", name: "HR system" },
  { id: "staff", name: "Staff scheduling" },
  { id: "supply", name: "Supply chain" },
];
const ITERATIONS = [1_000, 10_000, 100_000, 1_000_000];
const STEP_MS = 1100; // pace of the progress steps
const FINAL_MS = 700; // all steps ticked, counter full, before the answer shows
const MIN_LOADING_MS = 5800; // every query shows the twin animation at least 5 s on screen (timer starts a beat before it paints)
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
  const handled = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);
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
  // Arriving from Daentra Live:
  //   ?prefill=<scenario_id>  put that question in the box (the operator edits or presses Run)
  //   ?ask=<text>             the operator already typed a question on Live: run it
  useEffect(() => {
    if (handled.current) return;
    const ask = params.get("ask");
    if (ask) {
      handled.current = true;
      submit(ask);
      return;
    }
    const pre = params.get("prefill");
    if (!pre || !scenarios.length) return;
    handled.current = true;
    const sc = scenarios.find((x) => x.scenario_id === pre);
    if (sc) setText(sc.question);
    inputRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, scenarios]);

  const update = (id: number, patch: Partial<Extract<Turn, { kind: "run" }>>) =>
    setTurns((ts) => ts.map((t) => (t.id === id && t.kind === "run" ? { ...t, ...patch } : t)));

  async function run(scenario: ScenarioId, question: string, cvOn = cv) {
    if (busy) return;
    setBusy(true);
    const uid = nextId.current++;
    const rid = nextId.current++;
    setTurns((ts) => [...ts, { kind: "user", id: uid, text: question }, { kind: "run", id: rid, scenario, cv: cvOn, iterations: effectiveIterations(iterations, health?.sim_mode), step: 0 }]);
    const t0 = performance.now();
    const call = simulate({ scenario_id: scenario, include_cv_telemetry: cvOn, iterations });
    // The "running simulation" moment: steps tick, then the last one waits for the API,
    // and the whole thing lasts at least MIN_LOADING_MS so the twin animation always plays.
    for (let s = 1; s < STEPS.length; s++) {
      await sleep(STEP_MS);
      update(rid, { step: s });
    }
    const out = await call;
    const left = MIN_LOADING_MS - FINAL_MS - (performance.now() - t0);
    if (left > 0) await sleep(left);
    update(rid, { step: STEPS.length }); // all steps ticked, counter lands on the total
    await sleep(FINAL_MS);
    update(rid, { packet: out.packet, source: out.source, error: out.error });
    setBusy(false);
  }

  function submit(raw: string) {
    const q = raw.trim();
    if (!q) return;
    const id = routeQuestion(q);
    setText("");
    if (!id) {
      const nid = nextId.current++;
      setTurns((ts) => [
        ...ts,
        { kind: "user", id: nextId.current++, text: q },
        { kind: "note", id: nid, text: "The demo twin can’t answer that one. It runs five experiments today: why OR-3 runs late, losing Sarah Chen, adding 10% OR nursing staff, camera-tuned supply reordering, and the lobby vending machine. Try one of the suggested questions." },
      ]);
      return;
    }
    run(id, q);
  }

  function ask(e: React.FormEvent) {
    e.preventDefault();
    submit(text);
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
            <h2>Simulation runs</h2>
            <div className="seg" role="group" aria-label="Number of simulation runs">
              {ITERATIONS.map((n) => (
                <button key={n} type="button" aria-pressed={iterations === n} onClick={() => setIterations(n)}>
                  {n >= 1_000_000 ? "1M" : `${n / 1000}K`}
                </button>
              ))}
            </div>
            {effectiveIterations(iterations, health?.sim_mode) < iterations && (
              <p className="hint">The live engine runs at most {LIVE_MAX_ITERATIONS.toLocaleString()}.</p>
            )}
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
              <h1>Ask one of five clinic experiments.</h1>
              <p>Every answer is backed by thousands of simulation runs of this clinic, not a guess.</p>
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
                  {t.packet && <Evidence packet={t.packet} source={t.source ?? "api"} reason={t.error} />}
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
              <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about delays, staffing, supplies…" aria-label="Ask the twin" disabled={busy} />
              <button className="btn" type="submit" disabled={busy || !text.trim()}>Run experiment</button>
            </form>
          </div>
        </main>
      </div>
    </div>
  );
}
