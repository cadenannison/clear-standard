# Kickoff meeting — summary (2026-12-02)

Hackathon-relevant points from the [raw transcript](2026-12-02-kickoff-transcript.md), organized so we can split up the work.

## Strategy

- **Demo first, not production.** We're selling an idea, not a finished product. Hard-code wherever it saves time; the judges/sponsor won't be reading the code.
- **Core pitch: a digital twin of the clinic that agents (or people) can run experiments on.** "Run experiments on a fake world before the real one." Anyone can pipe camera data into an LLM and ask questions; the novel part is turning that data into a **simulation** that produces actionable, evidence-backed insights.
- **Trust angle:** an AI recommendation is just reasoning over inputs. Backing it with empirical results from thousands/billions of simulated runs adds a layer of trust for high-stakes operational decisions (staffing, scheduling, logistics, dispatch).
- **The primary user can be an agent**, not only a person in a chat window.
- **No new dashboard.** Healthcare staff hate "one more tool." Ship it as an **MCP server / Claude plugin** so it lives inside chat tools the clinic already uses (e.g. Claude Enterprise). Easy to build, and a strong selling point.
- **Scope:** model the whole clinic, but **focus the demo on the operating room (OR)**. Clinic-wide data (staffing, scheduling, supplies) feeds into the OR.
- **Hidden-connection value:** the payoff is in links between systems people wouldn't think to connect (e.g. OR camera data shifting supply orders, saving $X over 18 months). Claude alone can't simulate billions of interacting iterations; the engine can.
- **Be optimistic about the sponsor's hardware.** Assume best-in-class sensors and invent plausible computer-vision outputs.

## Architecture (demo version)

```
Synthetic data sources ──► Translators ──► Simulation engine ──► JSON results ──► Agent/LLM ──► Natural-language answer
 (CV/OR, HR, staffing,      (hard-coded)    (existing engine,                       (chat UI and/or MCP)
  supply chain, light EHR)                   tweaked + hard-coded)
```

- **Engine:** reuse a teammate's existing simulation engine (Python/Rust, discrete-event/probabilistic, runs huge numbers of small probability calculations). It accepts anything that can be expressed as tagged numbers and outputs JSON, which an agent turns into plain language.
- **Question → experiment:** the final product would use an LLM (API or local model) to design the statistical experiment. **For the demo, hard-code 5–10 example questions.**
- **Hosting:** self-hosted Supabase on a teammate's 2 TB machine (reachable over SSH) instead of a paid Supabase plan.

## Deliverables

1. **Synthetic datasets**, mocking a hospital's data sources:
   - Computer vision / OR sensor output (be creative about what the cameras detect)
   - HR (research real systems such as BambooHR so the schema looks real)
   - Staffing and scheduling
   - Logistics and supply chain / inventory
   - EHR, kept *very* lightweight
2. **Engine + translators:** hard-code the mapping from the datasets into the engine.
3. **User interface:**
   - Web chat interface showing the "running simulation…" moment, with a polished mock-up (scroll animations, etc.)
   - MCP server so the same thing works inside Claude
   - Optional: a mock hospital showing the data sources "plugging in"
4. **Demo video and pitch.**

## Demo questions (candidates)

- "Look at the past three months. What's gone well? Why does X keep failing?"
- "We're planning staffing for the next three months. What happens if we increase staff by 10%?"
- "We just let [an employee] go. What will the impact be? What was she covering?"
- Comedy beat for the video: "How would revenue change if we sold parts from a vending machine?" → simulation says: please don't.

## Work split

Roles that were named or volunteered in the meeting; the rest still needs an owner.

| Area | Owner | Notes |
|---|---|---|
| Simulation engine (copy over, tweak, hard-code mappings) | Engine owner (the teammate whose engine it is) | Also decides how much of the engine to share (see IP below) |
| Chat / web interface | James | |
| Design, visuals, pitch / product vision | Jay | |
| Computer-vision data: research what OR cameras could realistically capture | Volunteered ("I'll figure that out") | **Confirm who** |
| Synthetic datasets (HR, staffing, supply chain, EHR) | **Unassigned** | Start by researching what data real HR/logistics software logs |
| Self-hosted Supabase on the 2 TB machine | Teammate who owns the machine | **Confirm who** |
| MCP server | **Unassigned** | Small task |
| Implementation-agent demo (an agent that wires the twin into existing systems) | **Unassigned, stretch goal** | Hard to demo without a target system |

## Decisions

- Hard-code the experiment design and the data → engine translation for the demo.
- Use synthetic input data. **No live room scanning** for the first demo (scope creep).
- OR is the focus area. HR, logistics/supply chain, and staffing are the main simulated systems.
- MCP integration is part of the pitch.

## Open questions and stretch goals

- **Room scanning for the finals:** scan a real room (e.g. in the Tanner building) with a phone, tag it with CV, and feed it to the engine as a "proof of product." The pitch would be: fixed clinic cameras would do this far better. Still debated whether it helps the story or distracts from it.
- **IP / licensing:** the repo is public, so decide how much of the engine to include. Options: tweak the engine before including it, add a license, or rely on standard open-source DES tools (SimPy etc.), since the real IP is the translators.
- **Name:** something around "Twin" / "infinite applications" was floated (the transcript is garbled: "Twinitm", "In 20D"). Not decided.
- How to show the link between the sponsor's hardware data and back-office systems (HR, supply) in the demo.
