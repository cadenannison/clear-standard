// Daentra Live: what the cameras see on the surgical floor right now. Synthetic and
// deterministic: everything is a function of seconds since the page opened, so the
// demo ticks believably and always tells the same story. OR-3 (afternoon Ortho) runs
// behind with staff leaving mid-case, which is what the twin then explains.

export const HOSPITAL = { name: "Northgate General Hospital", unit: "Perioperative & Inpatient Services" };

export type OrStatus = "in_case" | "turnover" | "idle";
export interface OrRoom {
  id: "OR-1" | "OR-2" | "OR-3" | "OR-4";
  status: OrStatus;
  service: string;
  procedure: string;
  phase: string;
  staff: number;
  elapsed: string; // case or turnover clock
  behindMin: number; // >0 means behind schedule
  insight: string; // what the cameras noticed
}
export interface LiveState {
  clock: string;
  cameras: number;
  ors: OrRoom[];
  pacu: boolean[]; // 8 bays, occupied?
  preop: boolean[]; // 10 bays
  induction: [boolean, boolean];
  kpis: { label: string; value: string; note?: string; warn?: boolean }[];
  feed: { id: number; at: string; room: string; text: string; warn?: boolean }[];
}

const pad = (n: number) => String(Math.floor(n)).padStart(2, "0");
const hms = (sec: number) => `${Math.floor(sec / 3600)}:${pad((sec % 3600) / 60)}:${pad(sec % 60)}`;
const ms = (sec: number) => `${pad(sec / 60)}:${pad(sec % 60)}`;

// Wall clock for the scene: an afternoon list, starting at 14:12:05.
const START = 14 * 3600 + 12 * 60 + 5;
const clockAt = (s: number) => {
  const x = START + s;
  return `${pad(x / 3600)}:${pad((x % 3600) / 60)}:${pad(x % 60)}`;
};

// Camera events, replayed in order; one surfaces every few seconds.
const SCRIPT: { room: string; text: string; warn?: boolean }[] = [
  { room: "OR-3", text: "Circulator left room mid-case (supply run)", warn: true },
  { room: "OR-2", text: "Room cleaned · bed in position" },
  { room: "PACU", text: "Bay 4 discharged to ward" },
  { room: "OR-1", text: "Count verified · closing" },
  { room: "Pre-op", text: "Patient 4 marked and consented" },
  { room: "OR-3", text: "Staff back in room after 6 min", warn: true },
  { room: "OR-4", text: "Incision · timer started" },
  { room: "Supply", text: "Arthroscopy tray pulled (last on shelf)", warn: true },
  { room: "PACU", text: "Bay 4 admitted from OR-1" },
  { room: "OR-2", text: "Patient in room · time-out started" },
];
const FEED_EVERY = 7; // seconds between new events

export function liveState(s: number): LiveState {
  const t = Math.max(0, Math.floor(s));
  const behind3 = 14 + Math.floor(t / 45); // creeps up while you watch
  const or2Turnover = 12 * 60 + 40 + t;
  const ors: OrRoom[] = [
    { id: "OR-1", status: "in_case", service: "General", procedure: "Lap cholecystectomy", phase: "Closing", staff: 5, elapsed: hms(1 * 3600 + 22 * 60 + t), behindMin: 0, insight: "On schedule · count verified" },
    { id: "OR-2", status: "turnover", service: "Urology", procedure: "Next: TURP", phase: "Turnover", staff: 3, elapsed: ms(or2Turnover), behindMin: 0, insight: `Turnover ${Math.floor(or2Turnover / 60)} min (target 25)` },
    { id: "OR-3", status: "in_case", service: "Orthopedics", procedure: "Knee arthroscopy", phase: "Procedure", staff: 4, elapsed: hms(1 * 3600 + 51 * 60 + t), behindMin: behind3, insight: "Staff left room 2× mid-case today (13 min)" },
    { id: "OR-4", status: "in_case", service: "ENT", procedure: "Tonsillectomy", phase: t % 90 < 45 ? "Anesthesia" : "Incision", staff: 5, elapsed: hms(18 * 60 + t), behindMin: 0, insight: "On schedule" },
  ];
  const pacuOcc = [true, true, true, Math.floor(t / 20) % 2 === 0, true, true, false, false];
  const preopOcc = [true, true, true, true, true, true, Math.floor(t / 25) % 2 === 1, true, false, false];
  const shown = Math.min(SCRIPT.length, 4 + Math.floor(t / FEED_EVERY));
  const feed = [];
  for (let i = shown - 1; i >= Math.max(0, shown - 6); i--) {
    // Each event keeps the time it happened: the backlog a minute or so apart, new ones as they arrive.
    const at = clockAt(i < 4 ? (i - 4) * 95 : (i - 4) * FEED_EVERY);
    feed.push({ id: i, at: at.slice(0, 5), ...SCRIPT[i % SCRIPT.length] });
  }
  return {
    clock: clockAt(t),
    cameras: 14,
    ors,
    pacu: pacuOcc,
    preop: preopOcc,
    induction: [true, t % 60 < 30],
    kpis: [
      { label: "OR utilization today", value: "78%" },
      { label: "On-time starts", value: "54%", note: "target 80%", warn: true },
      { label: "Avg turnover", value: "31 min", note: "target 25", warn: true },
      { label: "PACU beds", value: `${pacuOcc.filter(Boolean).length} / 8` },
      { label: "Pre-op beds", value: `${preopOcc.filter(Boolean).length} / 10` },
    ],
    feed,
  };
}

// ---------------------------------------------------------------- Level 4
// Inpatient (med-surg) ward on the same floorplate. Cameras in each room see whether
// the bed is occupied, whether a patient is dressed and waiting to go home, when the
// room is being cleaned, and bed exits for fall-risk patients.

export type WardStatus = "occupied" | "discharge" | "cleaning" | "vacant";
export interface WardRoom { id: string; status: WardStatus; bedExit?: boolean; note: string }
export interface WardState {
  rooms: WardRoom[];
  kpis: LiveState["kpis"];
  feed: LiveState["feed"];
}

export const WARD_ROOMS = 26;
// Base pattern (index = room), then a few rooms change while you watch.
const BASE: WardStatus[] = [
  "occupied", "occupied", "discharge", "occupied", "occupied", "cleaning",
  "occupied", "occupied", "occupied", "discharge", "occupied", "vacant",
  "occupied", "occupied", "occupied", "occupied",
  "discharge", "occupied", "occupied", "occupied",
  "occupied", "cleaning", "occupied",
  "discharge", "occupied", "occupied",
];
const NOTES: Record<WardStatus, string> = {
  occupied: "Patient in bed",
  discharge: "Dressed, waiting for transport",
  cleaning: "Room being cleaned",
  vacant: "Ready for next patient",
};

const WARD_SCRIPT: { room: string; text: string; warn?: boolean }[] = [
  { room: "412", text: "Room ready · cleaning finished" },
  { room: "403", text: "Patient dressed, waiting 2 h 10 min", warn: true },
  { room: "Desk", text: "PACU requesting 2 beds" },
  { room: "416", text: "Bed exit · fall-risk patient", warn: true },
  { room: "406", text: "Cleaning started" },
  { room: "410", text: "Transport requested 47 min ago", warn: true },
  { room: "421", text: "Visitor in room" },
  { room: "412", text: "Admitted from PACU" },
];

export function wardState(sec: number): WardState {
  const t = Math.max(0, Math.floor(sec));
  const status = BASE.slice();
  if (t >= 30) status[11] = "occupied"; // the vacant room is filled from PACU
  if (Math.floor(t / 40) % 2 === 1) status[5] = "vacant"; // cleaning finishes, then the next one starts
  const bedExit = Math.floor(t / 6) % 3 === 0; // a fall-risk bed exit flickers on and off
  const rooms = status.map((st, i) => ({
    id: String(401 + i),
    status: st,
    bedExit: i === 15 && bedExit,
    note: i === 15 && bedExit ? "Bed exit · fall-risk patient" : NOTES[st],
  }));
  const count = (k: WardStatus) => status.filter((x) => x === k).length;
  const shown = Math.min(WARD_SCRIPT.length, 4 + Math.floor(t / FEED_EVERY));
  const feed = [];
  for (let i = shown - 1; i >= Math.max(0, shown - 6); i--) {
    feed.push({ id: i, at: clockAt(i < 4 ? (i - 4) * 95 : (i - 4) * FEED_EVERY).slice(0, 5), ...WARD_SCRIPT[i] });
  }
  return {
    rooms,
    kpis: [
      { label: "Beds occupied", value: `${WARD_ROOMS - count("vacant") - count("cleaning")} / ${WARD_ROOMS}` },
      { label: "Ready to discharge", value: String(count("discharge")), note: "waiting on transport", warn: true },
      { label: "Avg discharge wait", value: "2.4 h", note: "target 1 h", warn: true },
      { label: "Rooms cleaning", value: String(count("cleaning")) },
      { label: "PACU holds for beds", value: "2", warn: true },
    ],
    feed,
  };
}
