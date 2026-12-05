"use client";

// Step 2 of the demo story: Daentra Live, the camera-insights product Daentra already
// runs, across two floors of a hospital (tabs switch floors). It sets the scene; the
// new capability, the digital twin, opens from here (OR-3's alert, or "Test a new scenario").
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Floorplan } from "@/components/Floorplan";
import { WardFloor } from "@/components/WardFloor";
import { HOSPITAL, liveState, wardState, type OrRoom } from "@/lib/live";

const FLOORS = [
  { id: "L3", label: "Level 3 · Surgical" },
  { id: "L4", label: "Level 4 · Inpatient" },
] as const;
type FloorId = (typeof FLOORS)[number]["id"];

export default function Live() {
  const router = useRouter();
  const [t, setT] = useState(0);
  const [floor, setFloor] = useState<FloorId>("L3");
  const [selected, setSelected] = useState<string | null>(null);
  useEffect(() => {
    const start = performance.now();
    const id = setInterval(() => setT((performance.now() - start) / 1000), 1000);
    return () => clearInterval(id);
  }, []);
  const s = liveState(t);
  const w = wardState(t);
  const or3 = s.ors.find((o) => o.id === "OR-3")!;
  const openOr3 = () => router.push("/twin/?prefill=or3_bottleneck");
  const switchFloor = (f: FloorId) => {
    setFloor(f);
    setSelected(null);
  };

  const kpis = floor === "L3" ? s.kpis : w.kpis;
  const feed = floor === "L3" ? s.feed : w.feed;
  const selOr = floor === "L3" && selected ? s.ors.find((o) => o.id === selected) : null;
  const selRoom = floor === "L4" && selected ? w.rooms.find((r) => r.id === selected) : null;
  const discharge = w.rooms.filter((r) => r.status === "discharge").length;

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
          <span className="status ok"><i /> {s.cameras + 14} cameras live</span>
        </div>
      </header>

      <div className="live-body">
        <section className="live-plan">
          <div className="live-plan-head">
            <div className="floor-tabs" role="tablist" aria-label="Floors">
              {FLOORS.map((f) => (
                <button key={f.id} type="button" role="tab" aria-selected={floor === f.id} className={floor === f.id ? "active" : ""} onClick={() => switchFloor(f.id)}>
                  {f.label}
                </button>
              ))}
            </div>
            <div className="legend">
              {floor === "L3" ? (
                <>
                  <span><i className="lg in_case" /> In case</span>
                  <span><i className="lg turnover" /> Turnover</span>
                  <span><i className="lg alert" /> Behind schedule</span>
                  <span><i className="lg bed" /> Bed occupied</span>
                </>
              ) : (
                <>
                  <span><i className="lg occupied" /> Occupied</span>
                  <span><i className="lg discharge" /> Ready to discharge</span>
                  <span><i className="lg turnover" /> Cleaning</span>
                  <span><i className="lg bedexit" /> Bed exit</span>
                </>
              )}
              <span><i className="lg cam" /> Camera</span>
            </div>
          </div>

          {floor === "L3" ? (
            <Floorplan state={s} selected={selected} onSelect={(id: OrRoom["id"]) => setSelected(id)} onOpenTwin={openOr3} />
          ) : (
            <WardFloor rooms={w.rooms} selected={selected} onSelect={setSelected} />
          )}

          {/* The new capability, right under the live view. */}
          <div className="scenario-cta">
            <Link className="scenario-button" href="/twin/">
              <span className="new-badge">New</span>
              Test a new scenario →
            </Link>
          </div>
        </section>

        <aside className="live-side">
          <div className="kpis">
            {kpis.map((k) => (
              <div key={k.label} className={`kpi${k.warn ? " warn" : ""}`}>
                <span className="kpi-label">{k.label}</span>
                <b>{k.value}</b>
                {k.note && <span className="kpi-note">{k.note}</span>}
              </div>
            ))}
          </div>

          {floor === "L3" ? (
            <div className="alert-card">
              <span className="kicker">Camera alert</span>
              <h2>OR-3 is running {or3.behindMin} min behind</h2>
              <p>{or3.service} · {or3.procedure}. {or3.insight}. Third afternoon this week.</p>
              <button className="btn" type="button" onClick={openOr3}>Ask the twin why →</button>
            </div>
          ) : (
            <div className="alert-card">
              <span className="kicker">Camera alert</span>
              <h2>{discharge} patients ready to go home are still in beds</h2>
              <p>Cameras see them dressed and waiting 2.4 h on average for transport. Meanwhile PACU on Level 3 is holding 2 post-op patients for beds on this floor.</p>
              <Link className="btn" href="/twin/">Test a fix in the twin →</Link>
            </div>
          )}

          {selOr && (
            <div className="room-card">
              <span className="kicker">{selOr.id} · from the cameras</span>
              <p><b>{selOr.service}</b> · {selOr.procedure}</p>
              <p>{selOr.phase} · {selOr.elapsed} · {selOr.staff} staff</p>
              <p className="muted">{selOr.insight}</p>
            </div>
          )}
          {selRoom && (
            <div className="room-card">
              <span className="kicker">Room {selRoom.id} · from the cameras</span>
              <p><b>{selRoom.note}</b></p>
            </div>
          )}

          <div className="feed">
            <span className="kicker">Live from the cameras</span>
            <ol>
              {feed.map((e) => (
                <li key={`${floor}-${e.id}`} className={e.warn ? "warn" : ""}>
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
