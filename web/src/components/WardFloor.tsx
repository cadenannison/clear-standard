"use client";

// Level 4: an inpatient (med-surg) ward on the same floorplate as Level 3. Patient
// rooms line the outside walls (each with a window, a bed and an en-suite bathroom)
// around a racetrack corridor and a central unit core with the nurse station; the
// east wing has a second station. Daentra Live tints each room from its camera.
import type { WardRoom } from "@/lib/live";
import { Bed, Cameras, Columns, CORRIDOR, Door, type DoorSpec, OUTLINE, PlanFurniture, RoomShape, Spine, Windows } from "./Floorplan";

type Rect = [number, number, number, number];
type Side = "n" | "s" | "w" | "e"; // which wall faces the corridor

// Room shells in number order (401…426): west wing north, south, west; east wing north, east, south.
const SHELLS: { r: Rect; door: Side }[] = [
  ...Array.from({ length: 6 }, (_, i) => ({ r: [40 + i * 120, 60, 160 + i * 120, 170] as Rect, door: "s" as Side })),
  ...Array.from({ length: 6 }, (_, i) => ({ r: [640 - i * 120, 610, 760 - i * 120, 720] as Rect, door: "n" as Side })),
  ...Array.from({ length: 4 }, (_, i) => ({ r: [40, 500 - i * 110, 150, 610 - i * 110] as Rect, door: "e" as Side })),
  ...Array.from({ length: 4 }, (_, i) => ({ r: [920 + i * 110, 60, 1030 + i * 110, 170] as Rect, door: "s" as Side })),
  ...Array.from({ length: 3 }, (_, i) => ({ r: [1250, 170 + i * 93.3, 1360, 263.3 + i * 93.3] as Rect, door: "w" as Side })),
  ...Array.from({ length: 3 }, (_, i) => ({ r: [1140 - i * 110, 450, 1250 - i * 110, 560] as Rect, door: "n" as Side })),
];

const CORE: { name: string; r: Rect; fill?: string }[] = [
  { name: "", r: [150, 170, 760, 610], fill: CORRIDOR },
  { name: "Med room", r: [200, 220, 320, 300] },
  { name: "Clean supply", r: [320, 220, 440, 300] },
  { name: "Staff work", r: [440, 220, 580, 300] },
  { name: "Nourishment", r: [580, 220, 700, 300] },
  { name: "Nurse station", r: [200, 300, 700, 480], fill: "#f7fbfc" },
  { name: "Soiled utility", r: [200, 480, 320, 560] },
  { name: "Equipment", r: [320, 480, 440, 560] },
  { name: "Staff WC", r: [440, 480, 540, 560] },
  { name: "Family consult", r: [540, 480, 700, 560] },
  { name: "", r: [920, 170, 1250, 450], fill: CORRIDOR },
  { name: "Nurse station 2 · telemetry", r: [975, 225, 1195, 395], fill: "#f7fbfc" },
];
const LOUNGE = "M1000 560 L1360 560 L1360 720 L1320 760 L1000 760 Z";

const CAMS: [number, number][] = [
  [162, 182], [748, 182], [162, 598], [748, 598], [455, 182], [455, 598], [212, 468], [688, 468],
  [932, 182], [1238, 182], [932, 438], [1238, 438], [1183, 383], [1346, 574],
];

const DOORS_EXTRA: DoorSpec[] = [
  { x: 760, y: 390, w: 56, horiz: false }, { x: 920, y: 310, w: 56, horiz: false }, { x: 1000, y: 600, w: 60, horiz: false },
  { x: 450, y: 300, w: 40, horiz: true }, { x: 450, y: 480, w: 40, horiz: true }, { x: 1085, y: 395, w: 40, horiz: true },
];

function roomDoor(r: Rect, side: Side): DoorSpec {
  const [x0, y0, x1, y1] = r;
  if (side === "s") return { x: x0 + 28, y: y1, w: 34, horiz: true, swing: -1 };
  if (side === "n") return { x: x0 + 28, y: y0, w: 34, horiz: true, swing: 1 };
  if (side === "e") return { x: x1, y: y0 + 26, w: 34, horiz: false, swing: -1 };
  return { x: x0, y: y0 + 26, w: 34, horiz: false, swing: 1 };
}

/** Bed against the window wall, en-suite bathroom by the door. */
function Fittings({ r, side, on }: { r: Rect; side: Side; on: boolean }) {
  const [x0, y0, x1, y1] = r;
  const cx = (x0 + x1) / 2;
  const cy = (y0 + y1) / 2;
  const bath: Rect =
    side === "s" ? [x1 - 40, y1 - 40, x1 - 4, y1 - 4] : side === "n" ? [x1 - 40, y0 + 4, x1 - 4, y0 + 40]
    : side === "e" ? [x1 - 40, y1 - 40, x1 - 4, y1 - 4] : [x0 + 4, y1 - 40, x0 + 40, y1 - 4];
  const vertical = side === "s" || side === "n";
  const bed = vertical
    ? { x: cx - 13, y: side === "s" ? y0 + 30 : y1 - 76, w: 26, h: 46 }
    : { x: side === "e" ? x0 + 8 : x1 - 54, y: cy - 13, w: 46, h: 26 };
  return (
    <g>
      <g className="furniture"><rect x={bath[0]} y={bath[1]} width={bath[2] - bath[0]} height={bath[3] - bath[1]} rx={2} /></g>
      <Bed x={bed.x} y={bed.y} w={bed.w} h={bed.h} on={on} />
    </g>
  );
}

const SHORT: Record<WardRoom["status"], string> = { occupied: "", discharge: "READY TO GO", cleaning: "CLEANING", vacant: "VACANT" };

export function WardFloor({ rooms, selected, onSelect }: { rooms: WardRoom[]; selected: string | null; onSelect: (id: string) => void }) {
  return (
    <svg className="floorplan" viewBox="0 0 1400 840" role="img" aria-label="Level 4 inpatient floor plan with live camera status">
      <path d={OUTLINE} className="slab" />
      {CORE.map((c, i) => <RoomShape key={i} {...c} />)}
      <path d={LOUNGE} className="room" style={{ fill: "#fbfcfc" }} />
      <text className="room-label" x={1010} y={580}>FAMILY LOUNGE</text>
      <Spine />
      <path d={OUTLINE} className="exterior" />
      <Windows />
      <Columns />

      <g className="furniture">
        <path d="M300 350 L600 350 L600 430 L560 430 L560 390 L340 390 L340 430 L300 430 Z" />
        <rect x={1035} y={300} width={100} height={36} rx={18} />
        {Array.from({ length: 3 }, (_, i) => <rect key={`so${i}`} x={1030 + i * 90} y={610} width={70} height={26} rx={8} />)}
        {Array.from({ length: 3 }, (_, i) => <rect key={`sp${i}`} x={1030 + i * 90} y={690} width={70} height={26} rx={8} />)}
        <circle cx={1300} cy={660} r={18} />
      </g>

      {rooms.map((room, i) => {
        const { r, door } = SHELLS[i];
        const [x0, y0, x1, y1] = r;
        const cls = `ward-room ${room.status}${room.bedExit ? " bed-exit" : ""}${selected === room.id ? " active" : ""}`;
        return (
          <g key={room.id} className={cls} role="button" tabIndex={0} aria-label={`Room ${room.id}: ${room.note}`}
            onClick={() => onSelect(room.id)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onSelect(room.id)}>
            <rect x={x0} y={y0} width={x1 - x0} height={y1 - y0} className="room" />
            <rect x={x0 + 4} y={y0 + 4} width={x1 - x0 - 8} height={y1 - y0 - 8} rx={3} className="ward-tint" />
            <Fittings r={r} side={door} on={room.status === "occupied" || room.status === "discharge"} />
            <text x={x0 + 9} y={y0 + 19} className="ward-num">{room.id}</text>
            {SHORT[room.status] && <text x={x0 + 9} y={y1 - 9} className="ward-status">{SHORT[room.status]}</text>}
            {room.bedExit && <text x={x0 + 9} y={y1 - 9} className="ward-status alarm">BED EXIT</text>}
          </g>
        );
      })}
      {SHELLS.map((s, i) => <Door key={`d${i}`} {...roomDoor(s.r, s.door)} />)}
      {DOORS_EXTRA.map((d, i) => <Door key={`x${i}`} {...d} />)}
      <Cameras at={CAMS} />
      <PlanFurniture />
    </svg>
  );
}
