"use client";

// Surgical floor plan, drawn for this demo in the layout of a published sample
// 4-OR department (H formation: OR-3/OR-4 above, OR-1/OR-2 below, shared induction
// rooms between, sterile corridor on the left, recovery and pre-op beds to the right).
// Daentra Live's camera overlays sit on top. viewBox units are roughly centimetres / 2.
import type { LiveState, OrRoom } from "@/lib/live";

type Rect = [number, number, number, number]; // x0, y0, x1, y1

const OR_RECT: Record<OrRoom["id"], Rect> = {
  "OR-3": [170, 20, 335, 230],
  "OR-4": [335, 20, 500, 230],
  "OR-1": [170, 390, 335, 600],
  "OR-2": [335, 390, 500, 600],
};

const ROOMS: { name: string; r: Rect; fill?: string; vertical?: boolean }[] = [
  { name: "Sterile corridor", r: [20, 20, 90, 600], fill: "#f3f6f5", vertical: true },
  { name: "Equipment", r: [90, 20, 170, 250] },
  { name: "Sterile prep", r: [90, 250, 170, 370] },
  { name: "Anesth. work", r: [90, 370, 170, 600] },
  { name: "Induction 1", r: [170, 230, 285, 310] },
  { name: "Scrub", r: [285, 230, 385, 310] },
  { name: "Induction 2", r: [385, 230, 500, 310] },
  { name: "Corridor", r: [170, 310, 500, 390], fill: "#f3f6f5" },
  { name: "Main corridor", r: [500, 20, 560, 600], fill: "#f3f6f5", vertical: true },
  { name: "Changing F", r: [560, 20, 640, 120] },
  { name: "Changing M", r: [560, 120, 640, 220] },
  { name: "Supply store", r: [640, 20, 860, 220] },
  { name: "Dirty utility", r: [860, 20, 980, 120] },
  { name: "Cleaning", r: [860, 120, 980, 220] },
  { name: "", r: [560, 220, 980, 250], fill: "#f3f6f5" },
  { name: "Recovery · PACU", r: [560, 250, 880, 420] },
  { name: "Entrance", r: [880, 250, 980, 420], fill: "#f3f6f5" },
  { name: "", r: [560, 420, 980, 440], fill: "#f3f6f5" },
  { name: "Pre-op holding", r: [560, 440, 800, 600] },
  { name: "Table prep", r: [800, 440, 880, 600] },
  { name: "Doctors' room", r: [880, 440, 980, 520] },
  { name: "Reception", r: [880, 520, 980, 600] },
];

// Door: gap centre on a wall, orientation, swing direction.
const DOORS: { x: number; y: number; w: number; horiz: boolean; swing: 1 | -1 }[] = [
  { x: 307, y: 230, w: 26, horiz: true, swing: 1 },
  { x: 362, y: 230, w: 26, horiz: true, swing: 1 },
  { x: 307, y: 390, w: 26, horiz: true, swing: -1 },
  { x: 362, y: 390, w: 26, horiz: true, swing: -1 },
  { x: 170, y: 112, w: 22, horiz: false, swing: 1 },
  { x: 170, y: 500, w: 22, horiz: false, swing: 1 },
  { x: 500, y: 350, w: 40, horiz: false, swing: 1 },
  { x: 560, y: 315, w: 30, horiz: false, swing: 1 },
  { x: 560, y: 515, w: 30, horiz: false, swing: 1 },
  { x: 715, y: 220, w: 26, horiz: true, swing: -1 },
  { x: 980, y: 335, w: 48, horiz: false, swing: -1 },
];

// Camera positions: room corners clear of the labels (14 feeds).
const CAMERAS: [number, number][] = [
  [323, 32], [323, 218], [488, 32], [488, 218], [323, 402], [323, 588], [488, 402], [488, 588],
  [868, 262], [868, 408], [788, 452], [848, 32], [273, 242], [488, 242],
];

const STATUS_LABEL: Record<OrRoom["status"], string> = { in_case: "IN CASE", turnover: "TURNOVER", idle: "IDLE" };

function Bed({ x, y, on, w = 26, h = 44 }: { x: number; y: number; on: boolean; w?: number; h?: number }) {
  return (
    <g className={on ? "bed on" : "bed"}>
      <rect x={x} y={y} width={w} height={h} rx={4} />
      <rect x={x + 4} y={y + 4} width={w - 8} height={9} rx={3} className="pillow" />
    </g>
  );
}

function Door({ x, y, w, horiz, swing }: (typeof DOORS)[number]) {
  const h = w / 2;
  if (horiz) {
    const a = `M ${x - h} ${y} L ${x - h} ${y + swing * w} A ${w} ${w} 0 0 ${swing > 0 ? 0 : 1} ${x + h} ${y}`;
    return (
      <g className="door">
        <line x1={x - h} y1={y} x2={x + h} y2={y} className="gap" />
        <path d={a} />
      </g>
    );
  }
  const a = `M ${x} ${y - h} L ${x + swing * w} ${y - h} A ${w} ${w} 0 0 ${swing > 0 ? 1 : 0} ${x} ${y + h}`;
  return (
    <g className="door">
      <line x1={x} y1={y - h} x2={x} y2={y + h} className="gap" />
      <path d={a} />
    </g>
  );
}

function OrFurniture({ r }: { r: Rect }) {
  const cx = (r[0] + r[2]) / 2;
  const cy = (r[1] + r[3]) / 2;
  return (
    <g className="furniture">
      <rect x={cx - 11} y={cy - 32} width={22} height={64} rx={4} />
      <circle cx={cx - 22} cy={cy - 8} r={13} />
      <circle cx={cx + 22} cy={cy + 6} r={13} />
      <rect x={cx - 12} y={cy - 52} width={24} height={14} rx={3} />
      <rect x={r[2] - 34} y={cy - 12} width={18} height={24} rx={3} />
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
      <rect x={x0 + 3} y={y0 + 3} width={x1 - x0 - 6} height={y1 - y0 - 6} rx={3} className="or-tint" />
      <text x={x0 + 12} y={y0 + 24} className="or-name">{room.id}</text>
      <g transform={`translate(${x0 + 58} ${y0 + 12})`}>
        <rect width={room.status === "turnover" ? 70 : 56} height={16} rx={8} className="or-pill" />
        <text x={8} y={11.5} className="or-pill-text">{STATUS_LABEL[room.status]}</text>
      </g>
      {alert && (
        <g transform={`translate(${x0 + 12} ${y0 + 36})`}>
          <rect width={98} height={18} rx={4} className="or-behind" />
          <text x={7} y={13} className="or-behind-text">▲ {room.behindMin} min behind</text>
        </g>
      )}
      <text x={x0 + 12} y={y1 - 46} className="or-line strong">{room.procedure}</text>
      <text x={x0 + 12} y={y1 - 30} className="or-line">{room.service} · {room.phase}</text>
      <text x={x0 + 12} y={y1 - 14} className="or-line">{room.elapsed} · {room.staff} staff</text>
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
    <svg className="floorplan" viewBox="0 0 1000 620" role="img" aria-label="Surgical floor plan with live camera status">
      {/* Rooms and walls */}
      {ROOMS.map((room, i) => {
        const [x0, y0, x1, y1] = room.r;
        return (
          <g key={i}>
            <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} className="room" style={room.fill ? { fill: room.fill } : undefined} />
            {room.name && (room.vertical ? (
              <text className="room-label" transform={`translate(${(x0 + x1) / 2 + 4} ${(y0 + y1) / 2}) rotate(-90)`} textAnchor="middle">{room.name.toUpperCase()}</text>
            ) : (
              <text className="room-label" x={x0 + 8} y={y0 + 16}>{room.name.toUpperCase()}</text>
            ))}
          </g>
        );
      })}
      {Object.entries(OR_RECT).map(([id, [x0, y0, x1, y1]]) => (
        <rect key={id} x={x0} y={y0} width={x1 - x0} height={y1 - y0} className="room" />
      ))}

      {/* Fixtures */}
      {Object.values(OR_RECT).map((r, i) => <OrFurniture key={i} r={r} />)}
      <g className="furniture">
        {[0, 1, 2, 3, 4].map((i) => <rect key={i} x={660 + i * 40} y={50} width={14} height={150} rx={2} />)}
        {[0, 1, 2, 3].map((i) => <rect key={`l${i}`} x={570 + (i % 2) * 34} y={44 + Math.floor(i / 2) * 100} width={26} height={62} rx={2} />)}
        <rect x={880} y={50} width={80} height={20} rx={3} />
        <rect x={800} y={318} width={60} height={34} rx={6} />
        <text x={830} y={340} textAnchor="middle" className="room-label">NURSES</text>
        <rect x={895} y={466} width={70} height={30} rx={4} />
        <rect x={895} y={556} width={70} height={18} rx={4} />
        <rect x={812} y={470} width={56} height={22} rx={3} />
        <rect x={812} y={520} width={56} height={22} rx={3} />
      </g>
      <Bed x={214} y={252} on={state.induction[0]} h={40} />
      <Bed x={430} y={252} on={state.induction[1]} h={40} />
      {state.pacu.map((on, i) => <Bed key={`p${i}`} x={585 + (i % 3) * 62} y={i < 3 ? 274 : 362} on={on} />)}
      {state.preop.map((on, i) => <Bed key={`q${i}`} x={575 + (i % 4) * 56} y={i < 4 ? 464 : 548} on={on} h={40} />)}
      {DOORS.map((d, i) => <Door key={i} {...d} />)}

      {/* Live overlays */}
      {state.ors.map((room) => (
        <OrOverlay key={room.id} room={room} r={OR_RECT[room.id]} active={selected === room.id}
          onClick={() => (room.id === "OR-3" ? onOpenTwin() : onSelect(room.id))} />
      ))}
      {CAMERAS.map(([x, y], i) => (
        <g key={`c${i}`} className="cam" transform={`translate(${x} ${y})`}>
          <rect x={-7} y={-5} width={14} height={10} rx={2} />
          <circle r={2.6} className="lens" />
          <circle cx={8} cy={-6} r={2.4} className="rec" />
        </g>
      ))}
    </svg>
  );
}
