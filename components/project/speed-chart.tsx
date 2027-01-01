"use client";

import { useState, type PointerEvent } from "react";
import { formatDate, formatTime } from "@/lib/format";

type Point = { runId: string; startedAt: Date; durationMs: number };

/** One step, one line. The axis starts at zero, so small changes do not look large. */
export function SpeedChart({ step, points }: { step: string; points: Point[] }) {
  const [active, setActive] = useState<number | null>(null);
  const latest = points.at(-1);
  if (!latest || points.length < 2) {
    return (
      <figure>
        <figcaption className="font-semibold">{step}</figcaption>
        <p className="mt-2 text-muted-foreground">
          {latest ? `${formatMs(latest.durationMs)} in the only passed check. ` : "No passed check yet. "}
          The chart needs at least two.
        </p>
      </figure>
    );
  }

  const top = niceTop(Math.max(...points.map((point) => point.durationMs)));
  const x = (index: number) => (index / (points.length - 1)) * 100;
  const y = (ms: number) => 100 - (ms / top) * 100;
  const shownIndex = active ?? points.length - 1;
  const shown = points[shownIndex]!;

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (event.clientX - box.left) / box.width));
    setActive(Math.round(ratio * (points.length - 1)));
  };

  return (
    <figure>
      <figcaption className="flex flex-wrap items-baseline justify-between gap-x-4">
        <span className="font-semibold">{step}</span>
        <span className="text-sm text-muted-foreground">
          <strong className="text-foreground">{formatMs(shown.durationMs)}</strong>{" "}
          {active === null ? "in the latest passed check" : `on ${when(shown)}`}
        </span>
      </figcaption>
      <div aria-hidden="true" className="mt-4 grid grid-cols-[auto_1fr] gap-x-2 text-xs text-muted-foreground">
        <div className="flex h-32 flex-col justify-between text-right leading-none">
          <span className="-translate-y-1/2">{formatMs(top)}</span>
          <span>{formatMs(top / 2)}</span>
          <span className="translate-y-1/2">0</span>
        </div>
        <div className="px-1.5" onPointerMove={onPointerMove} onPointerLeave={() => setActive(null)}>
          <div className="relative h-32 border-b border-input">
            <div className="absolute inset-x-0 top-0 border-t" />
            <div className="absolute inset-x-0 top-1/2 border-t" />
            {active !== null ? (
              <div className="absolute inset-y-0 border-l border-input" style={{ left: `${x(active)}%` }} />
            ) : null}
            <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible">
              <polyline
                points={points.map((point, index) => `${x(index)},${y(point.durationMs)}`).join(" ")}
                fill="none"
                stroke="var(--primary)"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
              />
            </svg>
            <div
              className="absolute size-2.5 -translate-1/2 rounded-full bg-primary ring-2 ring-card"
              style={{ left: `${x(shownIndex)}%`, top: `${y(shown.durationMs)}%` }}
            />
          </div>
          <div className="mt-2 flex justify-between gap-4">
            <span>{formatDate(points[0]!.startedAt)}</span>
            <span className="text-right">{formatDate(latest.startedAt)}</span>
          </div>
        </div>
      </div>
      <details className="mt-2 text-sm print:hidden">
        <summary className="flex min-h-12 w-fit cursor-pointer items-center text-primary underline">
          Show as a table
        </summary>
        <table className="w-full text-left">
          <caption className="sr-only">Time taken by “{step}” in each passed check</caption>
          <thead>
            <tr className="border-b">
              <th scope="col" className="py-2">Check</th>
              <th scope="col" className="py-2 text-right">Time</th>
            </tr>
          </thead>
          <tbody>
            {[...points].reverse().map((point) => (
              <tr key={point.runId} className="border-b">
                <td className="py-2">{when(point)}</td>
                <td className="py-2 text-right font-mono">{formatMs(point.durationMs)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

const when = (point: Point) => `${formatDate(point.startedAt)}, ${formatTime(point.startedAt)} UTC`;
const formatMs = (ms: number) => `${Math.round(ms).toLocaleString("en-GB")} ms`;

/** The next round number: 1, 2 or 5 times a power of ten. */
function niceTop(max: number): number {
  const power = 10 ** Math.floor(Math.log10(Math.max(max, 1)));
  return ([1, 2, 5, 10].find((step) => step * power >= max) ?? 10) * power;
}
