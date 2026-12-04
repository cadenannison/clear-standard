"use client";

// Level 3 surgical floor, drawn for this demo the way real perioperative floors are
// laid out: an OR suite on the classic clean-core plan (four ORs around a restricted
// sterile core, ringed by a perimeter corridor), a central spine with stair towers and
// an elevator bank, pre-op and PACU in the east wing, and a public lobby that projects
// out at the entrance. Daentra Live's camera overlays sit on top.
// viewBox units ≈ 5 cm; the floor is roughly 68 m × 40 m.
import type { LiveState, OrRoom } from "@/lib/live";

type Rect = [number, number, number, number]; // x0, y0, x1, y1

/** Exterior outline: west wing, spine with stair towers, east wing, projecting lobby. */
export const OUTLINE = "M40 60 L760 60 L760 40 L920 40 L920 60 L1360 60 L1360 720 L1320 760 L1000 760 L1000 640 L920 640 L920 800 L760 800 L760 720 L40 720 Z";
export const inside = (x: number, y: number) =>
  (x > 40 && x < 760 && y > 60 && y < 720) || (x > 760 && x < 920 && y > 40 && y < 800) ||
  (x > 920 && x < 1360 && y > 60 && y < 560) || (x > 1000 && x < 1360 && y > 560 && y < 760) ||
  (x > 920 && x < 1000 && y > 560 && y < 640);

const OR_RECT: Record<OrRoom["id"], Rect> = {
  "OR-3": [100, 120, 320, 330],
  "OR-4": [380, 120, 600, 330],
  "OR-1": [100, 460, 320, 660],
  "OR-2": [380, 460, 600, 660],
};

export const CORRIDOR = "#f2f5f4";

/** The building's central spine: same on every floor (stairs, staff corridor, elevators). */
export const SPINE: { name: string; r: Rect; fill?: string; vertical?: boolean }[] = [
  { name: "Stair 1", r: [760, 40, 920, 130] },
  { name: "Staff corridor", r: [760, 130, 830, 720], fill: CORRIDOR, vertical: true },
  { name: "Staff lounge", r: [830, 130, 920, 270] },
  { name: "", r: [830, 270, 920, 300], fill: CORRIDOR },
  { name: "Elevators", r: [830, 300, 920, 470] },
  { name: "Lockers", r: [830, 470, 920, 560] },
  { name: "", r: [830, 560, 1000, 640], fill: CORRIDOR },
  { name: "Utility", r: [830, 640, 920, 720] },
  { name: "Stair 2", r: [760, 720, 920, 800] },
];
export type Rect4 = Rect;
const ROOMS: { name: string; r: Rect; fill?: string; vertical?: boolean; hide?: boolean }[] = [
  { name: "Perimeter corridor", r: [40, 60, 760, 720], fill: CORRIDOR, hide: true },
  { name: "Scrub", r: [320, 120, 380, 330] },
  { name: "Equipment", r: [600, 120, 700, 330] },
  { name: "Sterile core · restricted", r: [100, 330, 600, 460], fill: "#f7fbfc" },
  { name: "Anesthesia work", r: [600, 330, 700, 460] },
  { name: "Scrub", r: [320, 460, 380, 660] },
  { name: "Equipment", r: [600, 460, 700, 660] },
  { name: "Pre-op holding", r: [920, 60, 1260, 270] },
  { name: "Patient WC", r: [1260, 60, 1360, 140] },
  { name: "Consult", r: [1260, 140, 1360, 270] },
  { name: "", r: [920, 270, 1360, 300], fill: CORRIDOR },
  { name: "Recovery · PACU", r: [920, 300, 1360, 560] },
];
const LOBBY = "M1000 560 L1360 560 L1360 720 L1320 760 L1000 760 Z";

// Doors: gap centre on a wall; swing draws a leaf and arc, otherwise a sliding gap.
const DOORS: DoorSpec[] = [
  { x: 210, y: 120, w: 44, horiz: true, swing: -1 }, { x: 490, y: 120, w: 44, horiz: true, swing: -1 },
  { x: 210, y: 660, w: 44, horiz: true, swing: 1 }, { x: 490, y: 660, w: 44, horiz: true, swing: 1 },
  { x: 210, y: 330, w: 32, horiz: true }, { x: 490, y: 330, w: 32, horiz: true },
  { x: 210, y: 460, w: 32, horiz: true }, { x: 490, y: 460, w: 32, horiz: true },
  { x: 350, y: 330, w: 24, horiz: true }, { x: 350, y: 460, w: 24, horiz: true },
  { x: 600, y: 395, w: 30, horiz: false, swing: -1 },
  { x: 760, y: 200, w: 56, horiz: false }, { x: 760, y: 600, w: 56, horiz: false },
  { x: 830, y: 385, w: 60, horiz: false },
  { x: 980, y: 270, w: 44, horiz: true, swing: -1 }, { x: 1300, y: 300, w: 44, horiz: true, swing: 1 },
  { x: 980, y: 300, w: 44, horiz: true, swing: 1 }, { x: 1000, y: 600, w: 60, horiz: false },
  { x: 1180, y: 760, w: 80, horiz: true },
];

const CAMERAS: [number, number][] = [
  [306, 134], [306, 240], [586, 134], [586, 240], [306, 474], [306, 580], [586, 474], [586, 580],
  [1246, 74], [934, 256], [1346, 314], [934, 546], [1346, 546], [1346, 574],
];

const STATUS_LABEL: Record<OrRoom["status"], string> = { in_case: "IN CASE", turnover: "TURNOVER", idle: "IDLE" };

export function Bed({ x, y, on, w = 30, h = 50 }: { x: number; y: number; on: boolean; w?: number; h?: number }) {
  return (
    <g className={on ? "bed on" : "bed"}>
      <rect x={x} y={y} width={w} height={h} rx={5} />
      <rect x={x + 4} y={y + 4} width={w - 8} height={11} rx={3} className="pillow" />
    </g>
  );
}

export type DoorSpec = { x: number; y: number; w: number; horiz: boolean; swing?: 1 | -1 };
export function Door({ x, y, w, horiz, swing }: DoorSpec) {
  const h = w / 2;
  const gap = horiz ? <line x1={x - h} y1={y} x2={x + h} y2={y} className="door-gap" /> : <line x1={x} y1={y - h} x2={x} y2={y + h} className="door-gap" />;
  if (!swing) return gap;
  const d = horiz
    ? `M ${x - h} ${y} L ${x - h} ${y + swing * w} A ${w} ${w} 0 0 ${swing > 0 ? 0 : 1} ${x + h} ${y}`
    : `M ${x} ${y - h} L ${x + swing * w} ${y - h} A ${w} ${w} 0 0 ${swing > 0 ? 1 : 0} ${x} ${y + h}`;
  return (
    <g className="door">
      {gap}
      <path d={d} />
    </g>
  );
}

/** Exterior glazing: window runs along the outside walls. */
export function Windows() {
  const runs: [number, number, number, number][] = [];
  for (let x = 70; x < 740; x += 70) runs.push([x, 60, x + 38, 60], [x, 720, x + 38, 720]);
  for (let y = 100; y < 690; y += 70) runs.push([40, y, 40, y + 38]);
  for (let x = 950; x < 1340; x += 70) runs.push([x, 60, x + 38, 60]);
  for (let y = 90; y < 540; y += 60) runs.push([1360, y, 1360, y + 36]);
  runs.push([1020, 760, 1150, 760], [1210, 760, 1310, 760]);
  return (
    <g className="windows">
      {runs.map(([a, b, c, d], i) => <line key={i} x1={a} y1={b} x2={c} y2={d} />)}
    </g>
  );
}

export function Columns() {
  const pts: [number, number][] = [];
  for (let x = 100; x <= 1320; x += 110) for (let y = 120; y <= 720; y += 100) if (inside(x, y)) pts.push([x, y]);
  return <g className="columns">{pts.map(([x, y], i) => <rect key={i} x={x - 4} y={y - 4} width={8} height={8} />)}</g>;
}

/** Spine rooms with their fixtures (elevator cars, stair treads, lounge table). */
export function Spine() {
  return (
    <g>
      {SPINE.map((room, i) => <RoomShape key={i} {...room} />)}
      <g className="furniture">
        {[0, 1, 2, 3].map((i) => {
          const x = 840 + (i % 2) * 42, y = 330 + Math.floor(i / 2) * 60;
          return <g key={`e${i}`}><rect x={x} y={y} width={34} height={34} rx={2} /><line x1={x} y1={y} x2={x + 34} y2={y + 34} /><line x1={x + 34} y1={y} x2={x} y2={y + 34} /></g>;
        })}
        {Array.from({ length: 12 }, (_, i) => <line key={`n${i}`} x1={772 + i * 12} y1={66} x2={772 + i * 12} y2={122} />)}
        {Array.from({ length: 12 }, (_, i) => <line key={`m${i}`} x1={772 + i * 12} y1={728} x2={772 + i * 12} y2={792} />)}
        <rect x={845} y={170} width={60} height={40} rx={6} />
      </g>
    </g>
  );
}

/** A room rectangle with its label (rotated for tall corridors). */
export function RoomShape({ name, r, fill, vertical, hide }: { name: string; r: Rect; fill?: string; vertical?: boolean; hide?: boolean }) {
  const [x0, y0, x1, y1] = r;
  return (
    <g>
      <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} className="room" style={fill ? { fill } : undefined} />
      {name && !hide && (vertical ? (
        <text className="room-label" transform={`translate(${(x0 + x1) / 2 + 4} ${(y0 + y1) / 2}) rotate(-90)`} textAnchor="middle">{name.toUpperCase()}</text>
      ) : (
        <text className="room-label" x={x0 + 10} y={y0 + 20}>{name.toUpperCase()}</text>
      ))}
    </g>
  );
}

/** Scale bar and north arrow. */
export function PlanFurniture() {
  return (
    <>
      <g transform="translate(60 790)" className="scale">
        <rect width={100} height={6} /><rect x={100} width={100} height={6} className="alt" />
        <text x={0} y={22}>0</text><text x={90} y={22}>5 m</text><text x={186} y={22}>10 m</text>
      </g>
      <g transform="translate(1330 795)" className="north">
        <path d="M0 -22 L9 8 L0 2 L-9 8 Z" /><text y={24} textAnchor="middle">N</text>
      </g>
    </>
  );
}

export function Cameras({ at }: { at: [number, number][] }) {
  return (
    <>
      {at.map(([x, y], i) => (
        <g key={`c${i}`} className="cam" transform={`translate(${x} ${y})`}>
          <rect x={-8} y={-6} width={16} height={12} rx={2} />
          <circle r={3} className="lens" />
          <circle cx={9} cy={-7} r={2.8} className="rec" />
        </g>
      ))}
    </>
  );
}

function OrFurniture({ r }: { r: Rect }) {
  const cx = (r[0] + r[2]) / 2;
  const cy = (r[1] + r[3]) / 2 + 4;
  return (
    <g className="furniture">
      <rect x={cx - 14} y={cy - 40} width={28} height={80} rx={5} />
      <circle cx={cx - 28} cy={cy - 10} r={17} />
      <circle cx={cx + 28} cy={cy + 8} r={17} />
      <rect x={cx - 15} y={cy - 64} width={30} height={16} rx={3} />
      <rect x={r[2] - 46} y={cy - 16} width={22} height={30} rx={3} />
      <rect x={r[0] + 14} y={cy - 12} width={16} height={36} rx={2} />
    </g>
  );
}

function OrOverlay({ room, r, onClick, active }: { room: OrRoom; r: Rect; onClick: () => void; active: boolean }) {
  const [x0, y0, x1, y1] = r;
  const alert = room.behindMin > 0;
  const cls = `or ${room.status}${alert ? " alert" : ""}${active ? " active" : ""}`;
  return (
    <g className={cls} role="button" tabIndex={0} aria-label={`${room.id}: ${STATUS_LABEL[room.status]}${alert ? `, ${room.behindMin} minutes behind` : ""}`}
      onClick={onClick} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onClick()}>
      <rect x={x0 + 4} y={y0 + 4} width={x1 - x0 - 8} height={y1 - y0 - 8} rx={4} className="or-tint" />
      <text x={x0 + 14} y={y0 + 30} className="or-name">{room.id}</text>
      <g transform={`translate(${x0 + 76} ${y0 + 15})`}>
        <rect width={room.status === "turnover" ? 86 : 70} height={20} rx={10} className="or-pill" />
        <text x={10} y={14} className="or-pill-text">{STATUS_LABEL[room.status]}</text>
      </g>
      {alert && (
        <g transform={`translate(${x0 + 14} ${y0 + 44})`}>
          <rect width={124} height={22} rx={5} className="or-behind" />
          <text x={8} y={16} className="or-behind-text">▲ {room.behindMin} min behind</text>
        </g>
      )}
      <text x={x0 + 14} y={y1 - 50} className="or-line strong">{room.procedure}</text>
      <text x={x0 + 14} y={y1 - 32} className="or-line">{room.service} · {room.phase}</text>
      <text x={x0 + 14} y={y1 - 14} className="or-line">{room.elapsed} · {room.staff} staff</text>
    </g>
  );
}

export function Floorplan({ state, selected, onSelect, onOpenTwin }: {
  state: LiveState;
  selected: string | null;
  onSelect: (id: OrRoom["id"]) => void;
  onOpenTwin: () => void;
}) {
  return (
    <svg className="floorplan" viewBox="0 0 1400 840" role="img" aria-label="Level 3 surgical floor plan with live camera status">
      {/* Entrance canopy, outside the building line */}
      <rect x={1110} y={760} width={140} height={56} className="canopy" />
      <text x={1180} y={808} textAnchor="middle" className="room-label">MAIN ENTRANCE</text>

      <path d={OUTLINE} className="slab" />
      {ROOMS.map((room, i) => <RoomShape key={i} {...room} />)}
      <Spine />
      <path d={LOBBY} className="room" style={{ fill: "#fbfcfc" }} />
      <text className="room-label" x={1010} y={580}>LOBBY · FAMILY WAITING</text>
      {Object.entries(OR_RECT).map(([id, [x0, y0, x1, y1]]) => (
        <rect key={id} x={x0} y={y0} width={x1 - x0} height={y1 - y0} className="room" />
      ))}
      <path d={OUTLINE} className="exterior" />
      <Windows />
      <Columns />

      {/* Fixtures */}
      {Object.values(OR_RECT).map((r, i) => <OrFurniture key={i} r={r} />)}
      <g className="furniture">
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={`s${i}`} x={130 + i * 56} y={362} width={40} height={14} rx={2} />)}
        {[0, 1, 2, 3, 4, 5, 6].map((i) => <rect key={`t${i}`} x={130 + i * 56} y={420} width={40} height={14} rx={2} />)}
        <rect x={540} y={380} width={40} height={40} rx={2} />
        <line x1={540} y1={380} x2={580} y2={420} /><line x1={580} y1={380} x2={540} y2={420} />
        <rect x={1060} y={410} width={180} height={44} rx={22} />
        {Array.from({ length: 4 }, (_, r) => Array.from({ length: 8 }, (_, c) => <rect key={`w${r}${c}`} x={1030 + c * 24} y={606 + r * 30} width={15} height={15} rx={2} />))}
        <path d="M1250 600 L1340 600 L1340 640 L1300 640 L1300 620 L1250 620 Z" />
        {[0, 1, 2, 3].map((i) => <line key={`cp${i}`} x1={981 + i * 62} y1={80} x2={981 + i * 62} y2={250} className="curtain" />)}
      </g>
      <text x={1150} y={437} textAnchor="middle" className="room-label">NURSE STATION</text>
      <text x={1295} y={662} textAnchor="middle" className="room-label">RECEPTION</text>
      {state.preop.map((on, i) => <Bed key={`q${i}`} x={942 + (i % 5) * 62} y={i < 5 ? 86 : 204} on={on} h={48} />)}
      {state.pacu.map((on, i) => <Bed key={`p${i}`} x={960 + (i % 4) * 95} y={i < 4 ? 328 : 484} on={on} />)}
      {DOORS.map((d, i) => <Door key={i} {...d} />)}

      {/* Live overlays */}
      {state.ors.map((room) => (
        <OrOverlay key={room.id} room={room} r={OR_RECT[room.id]} active={selected === room.id}
          onClick={() => (room.id === "OR-3" ? onOpenTwin() : onSelect(room.id))} />
      ))}
      <Cameras at={CAMERAS} />
      <PlanFurniture />
    </svg>
  );
}
