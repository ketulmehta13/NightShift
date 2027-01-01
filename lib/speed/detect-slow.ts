export const NIGHTS_TO_LEARN = 14;
export const MIN_EXTRA_MS = 300;
/** How many typical deviations above normal count as unusual. */
const UNUSUAL = 3.5;
/** Turns a MAD into the scale of a standard deviation, for ordinary noise. */
const MAD_SCALE = 1.4826;

export type SpeedVerdict = { kind: "learning"; nights: number } | { kind: "normal" | "slow"; usualMs: number };

/** Compares tonight with earlier nights. Both the unusual and the 300 ms rule must hold. */
export function judgeSpeed(tonightMs: number, earlierMs: number[]): SpeedVerdict {
  if (earlierMs.length < NIGHTS_TO_LEARN) return { kind: "learning", nights: earlierMs.length };
  const usualMs = median(earlierMs);
  const spread = median(earlierMs.map((ms) => Math.abs(ms - usualMs))) * MAD_SCALE;
  const extra = tonightMs - usualMs;
  return { kind: extra >= MIN_EXTRA_MS && extra > UNUSUAL * spread ? "slow" : "normal", usualMs };
}

export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle]! : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2);
}
