"use client";

// Step 1 of the demo story: the operator signs in to Daentra Live, Daentra's existing
// camera-insights product, for their hospital. Pre-filled, one click. No real auth.
import { useRouter } from "next/navigation";
import { HOSPITAL } from "@/lib/live";

export default function SignIn() {
  const router = useRouter();
  const go = (e: React.FormEvent) => {
    e.preventDefault();
    router.push("/live/");
  };
  return (
    <main className="signin">
      <form className="signin-card" onSubmit={go}>
        <div className="brand signin-brand">
          <span className="mark" aria-hidden="true"><i /><i /><i /><i /></span>
          Daentra <span className="muted">Live</span>
        </div>
        <p className="signin-org">
          {HOSPITAL.name}
          <br />
          <span>{HOSPITAL.unit}</span>
        </p>
        <label>
          Work email
          <input type="email" defaultValue="operator@northgate.example" autoComplete="off" />
        </label>
        <label>
          Password
          <input type="password" defaultValue="demo-only" autoComplete="off" />
        </label>
        <button className="btn" type="submit">Sign in</button>
        <button className="btn ghost" type="button" onClick={() => router.push("/live/")}>Sign in with hospital SSO</button>
        <p className="signin-note">Demo environment · synthetic data · no real patients</p>
      </form>
    </main>
  );
}
