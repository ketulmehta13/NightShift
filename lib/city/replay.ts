import type { Building, Floor } from "./get-city";

/** One moment of the replay, for the building at `index`. */
export type Frame =
  | { index: number; kind: "arrive" | "result" | "done" }
  | { index: number; kind: "attempt"; attempt: number };

/** What a building looks like at one moment. */
export type View = {
  /** One per floor. "some" is an unstable step. */
  lights: ("on" | "off" | "some")[];
  smoke: boolean;
  /** Filled steps of the scaffolding, or null without scaffolding. */
  scaffold: number | null;
  lamp: "before" | "here" | "after";
};

/** Retells the last round from saved results. Nothing in it is made up. */
export function createReplay(buildings: Building[]): Frame[] {
  return buildings.flatMap((building, index): Frame[] => {
    if (!building.run || building.state === "running") return [];
    const attempts = Array.from({ length: building.attempts }, (_, n): Frame => ({ index, kind: "attempt", attempt: n + 1 }));
    return [
      { index, kind: "arrive" },
      { index, kind: "result" },
      ...attempts,
      ...(building.state === "fixed" ? [{ index, kind: "done" } as const] : []),
    ];
  });
}

/** Without a frame, every building shows its result. */
export function viewAt(building: Building, index: number, frame: Frame | null): View {
  const { floors, attempts, state } = building;
  const light = (floor: Floor) => (floor.result === "passed" ? "on" : floor.result === "unstable" ? "some" : "off");
  const isBroken = floors.some((floor) => floor.result === "failed");

  if (!frame || frame.index > index || (frame.index === index && frame.kind === "done")) {
    return {
      lights: floors.map(light),
      smoke: isBroken,
      scaffold: isBroken && attempts > 0 ? attempts : null,
      lamp: frame?.index === index ? "here" : "after",
    };
  }
  if (frame.index < index || frame.kind === "arrive") {
    return {
      lights: floors.map(() => "off"),
      smoke: false,
      scaffold: null,
      lamp: frame.index === index ? "here" : "before",
    };
  }
  return {
    lights: floors.map((floor) => (floor.repaired ? "off" : light(floor))),
    smoke: isBroken || state === "fixed",
    scaffold: frame.kind === "attempt" ? frame.attempt : null,
    lamp: "here",
  };
}

/** The same moment in words. */
export function describeFrame(building: Building, frame: Frame): string {
  const { name, floors, attempts, state } = building;
  if (frame.kind === "arrive") return `Checking ${name}.`;
  if (frame.kind === "done") return `${name}: the problem is fixed.`;
  if (frame.kind === "attempt") {
    const worked = frame.attempt === attempts && (state === "fix_proposed" || state === "fixed");
    return `${name}: fix attempt ${frame.attempt} ${worked ? "passed every test" : "did not solve it"}.`;
  }
  if (state === "stopped") return `${name}: the check did not finish.`;
  const broken = floors.filter((floor) => floor.result === "failed").map((floor) => `“${floor.step}”`);
  if (broken.length > 0) return `${name}: ${broken.join(", ")} failed.`;
  if (state === "problem") return `${name}: every step works, but one was much slower than usual.`;
  if (state === "fixed") return `${name}: an earlier problem was checked again.`;
  if (state === "unstable") return `${name}: a step failed once, then passed.`;
  return `${name}: every step works.`;
}
