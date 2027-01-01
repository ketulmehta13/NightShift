"use client";

import { PlayIcon, SquareIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BuildingArt } from "@/components/city/building-art";
import { FarSkyline, Sky } from "@/components/city/sky";
import { useOnScreen } from "@/components/city/use-on-screen";
import { LayeredCard } from "@/components/layers/layered-card";
import { StoryLink } from "@/components/report/report-view";
import { SampleLabel } from "@/components/report/sample-label";
import { StatusBadge } from "@/components/report/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import type { Building } from "@/lib/city/get-city";
import { createReplay, describeFrame, viewAt, type Frame } from "@/lib/city/replay";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const FRAME_MS = 900;

export function CityView({ buildings, night }: { buildings: Building[]; night: string }) {
  const [mode, setMode] = useState<"city" | "list">("city");
  const [openId, setOpenId] = useState<string | null>(null);
  const close = useCallback(() => setOpenId(null), []);
  const open = buildings.find((building) => building.id === openId);

  return (
    <LayeredCard
      onClose={close}
      backLabel="Back to the city"
      detailLabel={open ? `Project: ${open.name}` : "Project"}
      detail={open ? <BuildingDetail building={open} /> : null}
      base={
        <>
          <h1 className="text-4xl sm:text-5xl">The city</h1>
          <p className="mt-4 max-w-prose text-muted-foreground">
            Each building is a website. Lit windows are steps that work, and dark windows are steps that failed.
          </p>
          <div role="group" aria-label="Show as" className="mt-6 flex gap-2">
            {(["city", "list"] as const).map((value) => (
              <Button
                key={value}
                size="lg"
                variant={mode === value ? "default" : "outline"}
                aria-pressed={mode === value}
                onClick={() => setMode(value)}
              >
                {value === "city" ? "City" : "List"}
              </Button>
            ))}
          </div>
          {mode === "city" ? (
            <Street buildings={buildings} night={night} onOpen={setOpenId} isCovered={open !== undefined} />
          ) : (
            <BuildingList buildings={buildings} />
          )}
        </>
      }
    />
  );
}

export function Street({
  buildings,
  night,
  onOpen,
  isCovered,
}: {
  buildings: Building[];
  night: string;
  onOpen: (id: string) => void;
  isCovered: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const isMoving = useOnScreen(ref) && !isCovered;
  const frames = useMemo(() => createReplay(buildings), [buildings]);
  const [position, setPosition] = useState<number | null>(null);
  const frame: Frame | null = position === null ? null : (frames[position] ?? null);
  const live = buildings.filter((building) => building.state === "running");

  useEffect(() => {
    if (position === null || !isMoving) return;
    const timer = setTimeout(() => setPosition(position + 1 < frames.length ? position + 1 : null), FRAME_MS);
    return () => clearTimeout(timer);
  }, [position, isMoving, frames.length]);

  return (
    <div ref={ref} data-paused={isMoving ? undefined : ""} className="city mt-4">
      <div className="relative overflow-hidden rounded-lg border">
        <Sky />
        <ul className="relative flex flex-wrap pt-16">
          {buildings.map((building, index) => {
            const view = viewAt(building, index, frame);
            return (
              <li key={building.id} className="flex min-w-1/2 flex-1 flex-col sm:min-w-1/3 md:min-w-1/4">
                <button
                  type="button"
                  onClick={() => onOpen(building.id)}
                  className="group flex grow cursor-pointer flex-col rounded-lg text-left -outline-offset-4"
                >
                  <span className="relative block">
                    <FarSkyline />
                    <span className="mx-auto block max-w-44 px-3 transition-transform duration-[120ms] group-active:scale-[0.98] motion-reduce:transition-none motion-reduce:group-active:scale-100">
                      <BuildingArt floors={building.floors} view={view} />
                    </span>
                  </span>
                  <span className="relative -mr-px block h-3 overflow-hidden bg-city-street">
                    <span data-lamp={view.lamp} className="city-lamp absolute inset-0">
                      <span className="mx-auto mt-1 block h-1 w-8 rounded-full bg-window" />
                    </span>
                  </span>
                  <span className="-mr-px block grow bg-card px-3 pt-3 pb-4 text-center">
                    <span className="block font-bold break-words">{building.name}</span>
                    <StatusBadge status={building.state} />
                    {building.isSample ? <span className="block text-sm text-muted-foreground">Sample</span> : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2">
        {frames.length > 0 ? (
          <Button size="lg" variant="outline" onClick={() => setPosition(position === null ? 0 : null)}>
            {position === null ? <PlayIcon aria-hidden="true" /> : <SquareIcon aria-hidden="true" />}
            {position === null ? "Play the replay" : "Stop the replay"}
          </Button>
        ) : null}
        <p className="min-w-0 basis-64 grow">
          <span className="block text-sm font-semibold">
            {live.length > 0 && position === null
              ? `Live: checking ${live.map((building) => building.name).join(", ")}`
              : `Replay of ${night}`}
          </span>
          <span role="status" className="block text-muted-foreground">
            {frame ? describeFrame(buildings[frame.index]!, frame) : ""}
          </span>
        </p>
      </div>
    </div>
  );
}

function BuildingList({ buildings }: { buildings: Building[] }) {
  return (
    <ul className="mt-4 divide-y border-y">
      {buildings.map((building) => (
        <li key={building.id} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
          <span className="min-w-0">
            <Link
              href={`/projects/${building.id}`}
              className="flex min-h-12 items-center font-semibold break-words text-primary underline"
            >
              {building.name}
            </Link>
            <span className="block pb-2 text-sm text-muted-foreground">
              {building.isSample ? "Sample. " : ""}
              {building.run
                ? `${formatDate(building.run.startedAt)}: ${countWorking(building)}`
                : "No check has run yet"}
            </span>
          </span>
          <StatusBadge status={building.state} />
        </li>
      ))}
    </ul>
  );
}

const countWorking = ({ floors }: Building) =>
  `${floors.filter((floor) => floor.result === "passed").length} of ${floors.length} steps passed`;

function BuildingDetail({ building }: { building: Building }) {
  const { id, name, isSample, run, state, floors, stories } = building;
  return (
    <>
      {isSample ? (
        <div className="mb-4">
          <SampleLabel />
        </div>
      ) : null}
      <h2 className="text-[28px] leading-9">{name}</h2>
      <div className="mt-2">
        <StatusBadge status={state} />
      </div>
      <p className="mt-2 text-muted-foreground">
        {run ? `Last checked on ${formatDate(run.startedAt)}.` : "No check has run yet."}
      </p>
      {stories.length > 0 ? (
        <ul className="mt-6 space-y-4">
          {stories.map((story) => (
            <li key={story.id}>
              <StoryLink story={story} />
            </li>
          ))}
        </ul>
      ) : null}
      {floors.length > 0 ? (
        <ul className="mt-6 divide-y border-y">
          {floors.map((floor) => (
            <li key={floor.step} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
              <span className="font-semibold">{floor.step}</span>
              <StatusBadge status={floor.result} />
            </li>
          ))}
        </ul>
      ) : null}
      <div className="mt-8 flex flex-wrap gap-4">
        {run ? (
          <Link href={`/reports/${run.id}`} className={buttonVariants({ size: "lg" })}>
            Read the report
          </Link>
        ) : null}
        <Link href={`/projects/${id}`} className={cn(buttonVariants({ variant: "outline", size: "lg" }))}>
          See its history
        </Link>
      </div>
    </>
  );
}
