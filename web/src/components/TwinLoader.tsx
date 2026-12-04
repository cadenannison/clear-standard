"use client";

// The "simulating" moment: a looping, text-free render of the clinic's digital twin
// (staff and equipment blurring round the table) with the real progress steps and a
// run counter drawn on top. The video carries no scenario wording, so it never
// suggests the twin is testing something other than what was asked.
import { useEffect, useRef, useState } from "react";

const BASE = process.env.NEXT_PUBLIC_BASE_PATH || "";

/** Counter target while waiting: approaches the total, never reaches it until done. */
export function countAt(total: number, elapsedMs: number): number {
  // Bigger runs take longer, so ease toward the total more slowly.
  const tau = 600 + 300 * Math.max(0, Math.log10(total / 1000));
  return Math.floor(total * 0.97 * (1 - Math.exp(-elapsedMs / tau)));
}

export function TwinLoader({ steps, step, iterations }: { steps: string[]; step: number; iterations: number }) {
  const SIM = Math.max(0, steps.findIndex((s) => s.includes("{n}"))); // counting starts at the step that runs the simulations
  const done = step >= steps.length;
  const [count, setCount] = useState(0);
  const start = useRef<number | null>(null);
  const video = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) video.current?.pause();
  }, []);

  useEffect(() => {
    if (done) return setCount(iterations);
    if (step < SIM) return setCount(0);
    let raf = 0;
    const tick = (now: number) => {
      if (start.current == null) start.current = now;
      setCount(countAt(iterations, now - start.current));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [step, done, iterations, SIM]);

  return (
    <div className="loader">
      <div className="loader-media">
        <video ref={video} src={`${BASE}/twin-loading.mp4?v=2`} poster={`${BASE}/twin-loading-poster.png?v=2`} autoPlay muted loop playsInline aria-hidden="true" />
      </div>
      <div className="loader-panel" aria-live="polite">
        <ol className="loader-steps">
          {steps.map((s, i) => (
            <li key={s} className={i < step ? "done" : i === step ? "active" : ""}>
              <i /> {s.replace("{n}", iterations.toLocaleString())}
            </li>
          ))}
        </ol>
        <div className="loader-progress">
          <div className="loader-count">
            <b>{count.toLocaleString()}</b> / {iterations.toLocaleString()} runs
          </div>
          <div className="loader-bar"><i style={{ width: `${(count / iterations) * 100}%` }} /></div>
        </div>
      </div>
    </div>
  );
}
