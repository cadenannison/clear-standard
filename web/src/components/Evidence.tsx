// Renders one EvidencePacket: headline, delta cards, p10/p50/p90 chart,
// bottlenecks by source system, and the audit receipt.
import type { BottleneckFinding, ChartPoint, EvidencePacket } from "@/contracts/types";

const SOURCE_NAME: Record<BottleneckFinding["source_system"], string> = {
  CV_SENSOR: "OR cameras",
  EHR: "EHR",
  HR: "HR",
  STAFFING: "Staffing",
  SUPPLY_CHAIN: "Supply chain",
};

function Chart({ title, series }: { title: string; series: ChartPoint[] }) {
  if (series.length === 0) return null;
  const max = Math.max(100, ...series.flatMap((p) => [p.baseline_pct, p.scenario_pct]));
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <div className="chart-rows">
        {series.map((p) => (
          <div className="chart-row" key={p.bucket}>
            <span className="chart-bucket">{p.bucket}</span>
            <div className="chart-bars">
              <div className="bar base" style={{ width: `${(p.baseline_pct / max) * 100}%` }}>
                <span>{p.baseline_pct.toFixed(0)}%</span>
              </div>
              <div className="bar scen" style={{ width: `${(p.scenario_pct / max) * 100}%` }}>
                <span>{p.scenario_pct.toFixed(0)}%</span>
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="legend">
        <span><i className="sw base" /> Today</span>
        <span><i className="sw scen" /> With the change</span>
      </div>
    </figure>
  );
}

export function Evidence({ packet, source, reason }: { packet: EvidencePacket; source: "api" | "fixtures"; reason?: string }) {
  const r = packet.audit_receipt;
  return (
    <article className="evidence">
      <div className="ev-top">
        <span className="badge">{packet.confidence_badge}</span>
        <span className={`badge ${r.include_cv_telemetry ? "on" : "off"}`}>
          OR cameras {r.include_cv_telemetry ? "ON" : "OFF"}
        </span>
        {source === "fixtures" && <span className="badge warn">Recording · {r.engine_mode} engine</span>}
      </div>
      {source === "fixtures" && (
        <p className="hint" role="status">
          This is a recorded result from the {r.engine_mode} engine, not a fresh run. Reason: {reason ?? "unknown"}.
        </p>
      )}
      <h2 className="ev-headline">{packet.headline}</h2>
      <p className="ev-summary">{packet.plain_language_summary}</p>
      <div className="ev-rec">
        <span className="kicker">Recommendation</span>
        <p>{packet.recommendation}</p>
      </div>

      <div className="cards">
        {packet.delta_cards.map((c) => (
          <div className={`card ${c.sentiment}`} key={c.label}>
            <span className="card-label">{c.label}</span>
            <span className="card-values">
              {c.baseline_value} <span aria-hidden="true">→</span> <b>{c.scenario_value}</b>
            </span>
            <span className="card-delta">{c.delta_display}</span>
          </div>
        ))}
      </div>

      <Chart title={packet.chart_title} series={packet.chart_series} />

      <section className="bottlenecks">
        <span className="kicker">What the twin found</span>
        <ol>
          {packet.top_bottlenecks.map((b) => (
            <li key={b.entity + b.source_system}>
              <div className="bn-head">
                <span className={`src src-${b.source_system}`}>{SOURCE_NAME[b.source_system]}</span>
                <span className="bn-entity">{b.entity}</span>
                <span className="impact" aria-label={`impact ${Math.round(b.impact_score * 100)} of 100`}>
                  <i style={{ width: `${b.impact_score * 100}%` }} />
                </span>
              </div>
              <p>{b.summary}</p>
            </li>
          ))}
        </ol>
      </section>

      <details className="receipt">
        <summary>Evidence receipt</summary>
        <dl>
          <div><dt>Simulation runs</dt><dd>{r.iterations.toLocaleString()}</dd></div>
          <div><dt>Horizon</dt><dd>{r.horizon_days} days</dd></div>
          <div><dt>Seed</dt><dd>{r.seed}</dd></div>
          <div><dt>Runtime</dt><dd>{r.runtime_ms.toLocaleString()} ms</dd></div>
          <div><dt>Engine</dt><dd>{r.engine_mode}</dd></div>
          <div><dt>Data sources</dt><dd>{r.data_sources_used.join(" · ")}</dd></div>
        </dl>
      </details>
    </article>
  );
}
