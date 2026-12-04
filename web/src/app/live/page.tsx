"use client";

// Step 2 of the demo story: Daentra Live, the camera-insights product Daentra already
// runs, shown across a hospital surgical floor. It sets the scene; the new capability,
// the digital twin, opens from here (OR-3's alert, or "Test a change in the twin").
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Floorplan } from "@/components/Floorplan";
import { HOSPITAL, liveState, type OrRoom } from "@/lib/live";

// One-click scenarios (each routes to a twin experiment).
const EXAMPLES = [
  "What if we add 10% more OR nurses?",
  "What happens if Sarah Chen leaves?",
  "What if cameras tune supply reorder levels?",
  "What if we put a vending machine in the lobby?",
];

export default function Live() {
  const router = useRouter();
  const [t, setT] = useState(0);
  const [selected, setSelected] = useState<OrRoom["id"] | null>(null);
  useEffect(() => {
    const start = performance.now();
    const id = setInterval(() => setT((performance.now() - start) / 1000), 1000);
    return () => clearInterval(id);
  }, []);
  const s = liveState(t);
  const or3 = s.ors.find((o) => o.id === "OR-3")!;
  const sel = selected ? s.ors.find((o) => o.id === selected) : null;
  const openOr3 = () => router.push("/twin/?prefill=or3_bottleneck");
  const [question, setQuestion] = useState("");
  const askTwin = (e: React.FormEvent) => {
    e.preventDefault();
    const q = question.trim();
    router.push(q ? `/twin/?ask=${encodeURIComponent(q)}` : "/twin/");
  };
  const runExample = (q: string) => router.push(`/twin/?ask=${encodeURIComponent(q)}`);

  return (
    <div className="live">
      <header className="top">
        <div className="brand">
          <span className="mark" aria-hidden="true"><i /><i /><i /><i /></span>
          Daentra <span className="muted">Live</span>
          <span className="live-org">{HOSPITAL.name} · {HOSPITAL.unit}</span>
        </div>
        <div className="top-right">
          <span className="live-clock">{s.clock}</span>
          <span className="status ok"><i /> {s.cameras} cameras live</span>
        </div>
      </header>

      <div className="live-body">
        <section className="live-plan">
          <div className="live-plan-head">
            <h1>Surgical floor</h1>
            <div className="legend">
              <span><i className="lg in_case" /> In case</span>
              <span><i className="lg turnover" /> Turnover</span>
              <span><i className="lg alert" /> Behind schedule</span>
              <span><i className="lg bed" /> Bed occupied</span>
              <span><i className="lg cam" /> Camera</span>
            </div>
          </div>
          <Floorplan state={s} selected={selected} onSelect={setSelected} onOpenTwin={openOr3} />

          {/* The new capability, front and centre under the live view. */}
          <form className="scenario-bar" onSubmit={askTwin}>
            <div className="scenario-head">
              <span className="new-badge">New · Digital twin</span>
              <h2>Test a new scenario</h2>
              <p>Try any change on a digital copy of this floor first. The twin runs thousands of simulations and shows what would happen before you touch the real one.</p>
            </div>
            <div className="scenario-ask">
              <input value={question} onChange={(e) => setQuestion(e.target.value)} placeholder="What if we add 10% more OR nurses?" aria-label="Describe a scenario to test" />
              <button className="btn" type="submit">Run in the twin →</button>
            </div>
            <div className="scenario-examples" aria-label="Example scenarios">
              {EXAMPLES.map((q) => (
                <button key={q} type="button" className="chip" onClick={() => runExample(q)}>{q}</button>
              ))}
            </div>
          </form>
        </section>

        <aside className="live-side">
          <div className="kpis">
            {s.kpis.map((k) => (
              <div key={k.label} className={`kpi${k.warn ? " warn" : ""}`}>
                <span className="kpi-label">{k.label}</span>
                <b>{k.value}</b>
                {k.note && <span className="kpi-note">{k.note}</span>}
              </div>
            ))}
          </div>

          <div className="alert-card">
            <span className="kicker">Camera alert</span>
            <h2>OR-3 is running {or3.behindMin} min behind</h2>
            <p>{or3.service} · {or3.procedure}. {or3.insight}. Third afternoon this week.</p>
            <button className="btn" type="button" onClick={openOr3}>Ask the twin why →</button>
          </div>

          {sel && (
            <div className="room-card">
              <span className="kicker">{sel.id} · from the cameras</span>
              <p><b>{sel.service}</b> · {sel.procedure}</p>
              <p>{sel.phase} · {sel.elapsed} · {sel.staff} staff</p>
              <p className="muted">{sel.insight}</p>
            </div>
          )}

          <div className="feed">
            <span className="kicker">Live from the cameras</span>
            <ol>
              {s.feed.map((e) => (
                <li key={e.id} className={e.warn ? "warn" : ""}>
                  <span className="feed-at">{e.at}</span>
                  <span className="feed-room">{e.room}</span>
                  <span>{e.text}</span>
                </li>
              ))}
            </ol>
          </div>

        </aside>
      </div>
    </div>
  );
}
