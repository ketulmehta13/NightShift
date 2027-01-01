import type { Floor } from "@/lib/city/get-city";
import type { View } from "@/lib/city/replay";
import { cn } from "@/lib/utils";

const WIDTH = 140;
const HEIGHT = 224;
const LEFT = 24;
const COLUMNS = [0, 1, 2, 3];
const ROW = 18;
const MAX_FLOORS = 8;

/** The drawing is decorative: the same facts are in the text next to it. */
export function BuildingArt({ floors, view }: { floors: Floor[]; view: View }) {
  const shown = pickFloors(floors);
  const rowsPerFloor = Math.max(1, Math.round(6 / Math.max(1, shown.length)));
  // A building without results still needs walls.
  const rows = shown.length > 0 ? shown.flatMap((index) => Array.from({ length: rowsPerFloor }, () => index)) : Array(5).fill(-1);
  const wallHeight = rows.length * ROW + 34;
  const top = HEIGHT - wallHeight;

  return (
    <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true" className="relative block w-full">
      <rect x={LEFT + 34} y={top - 8} width="24" height="9" className="fill-city-wall" />
      <rect x={LEFT} y={top} width="92" height={wallHeight} className="fill-city-wall" />
      <rect x={LEFT - 3} y={top} width="98" height="4" className="fill-city-trim" />
      <rect x={LEFT + 38} y={HEIGHT - 20} width="16" height="20" className="fill-city-dark" />
      {rows.map((floor: number, row) =>
        COLUMNS.map((column) => {
          const light = view.lights[floor] ?? "off";
          const isLit = light === "on" || (light === "some" && (row + column) % 2 === 0);
          const place = { x: LEFT + 11 + column * 19, y: top + 12 + row * ROW, width: 13, height: 11 };
          return (
            <g key={`${row}-${column}`}>
              <rect {...place} className="fill-city-dark" />
              <rect {...place} className={cn("city-fade fill-window", !isLit && "opacity-0")} />
            </g>
          );
        }),
      )}
      <g className={cn("city-fade", !view.smoke && "opacity-0")}>
        {[0, 1, 2].map((puff) => (
          <circle
            key={puff}
            cx={LEFT + 46 + puff * 5}
            cy={top - 12 - puff * 8}
            r={5 + puff * 2}
            className="city-smoke fill-city-smoke"
            style={{ animationDelay: `${puff * -1.6}s` }}
          />
        ))}
      </g>
      <Scaffold top={top} filled={view.scaffold} />
    </svg>
  );
}

/** Three steps, because the agent has three attempts. */
function Scaffold({ top, filled }: { top: number; filled: number | null }) {
  const poles = [LEFT - 10, LEFT + 102];
  const gap = (HEIGHT - top - 20) / 3;
  return (
    <g className={cn("city-scaffold", filled === null && "city-scaffold-away")}>
      {poles.map((x) => (
        <rect key={x} x={x - 1.5} y={top + 8} width="3" height={HEIGHT - top - 8} className="fill-city-trim" />
      ))}
      {[1, 2, 3].map((step) => {
        const y = HEIGHT - step * gap;
        return (
          <g key={step}>
            <rect x={LEFT - 12} y={y} width="116" height="6" className="fill-city-dark stroke-city-trim" />
            <rect
              x={LEFT - 12}
              y={y}
              width="116"
              height="6"
              className={cn("city-fade fill-primary", (filled ?? 0) < step && "opacity-0")}
            />
          </g>
        );
      })}
    </g>
  );
}

/** A tall building shows eight steps, and never leaves out a broken one for a working one. */
function pickFloors(floors: Floor[]): number[] {
  const order = floors.map((_, index) => index);
  if (order.length <= MAX_FLOORS) return order;
  const isPlain = (index: number) => floors[index]!.result === "passed" && !floors[index]!.repaired;
  return [...order.filter((i) => !isPlain(i)), ...order.filter(isPlain)].slice(0, MAX_FLOORS).sort((a, b) => a - b);
}
