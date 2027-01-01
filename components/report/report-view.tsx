"use client";

import { ChevronRightIcon } from "lucide-react";
import Link from "next/link";
import { useCallback, useState, type MouseEvent } from "react";
import { LayeredCard } from "@/components/layers/layered-card";
import { SampleLabel } from "@/components/report/sample-label";
import { StatusBadge } from "@/components/report/status-badge";
import { StoryCard } from "@/components/report/story-card";
import { formatDate, formatTime } from "@/lib/format";
import { decisionText, summariseReport } from "@/lib/reports/summarise-report";
import type { PublicReport, PublicStory } from "@/lib/schemas/report";

export function ReportView({ report }: { report: PublicReport }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const close = useCallback(() => setOpenId(null), []);
  const openStory = report.stories.find((story) => story.id === openId);

  return (
    <LayeredCard
      onClose={close}
      detailLabel={openStory ? `Story: ${openStory.headline}` : "Story"}
      detail={
        openStory ? (
          <>
            <StoryCard story={openStory} isSample={report.isSample} labelOnPhonesOnly />
            <Link href={`/stories/${openStory.id}`} className="mt-8 inline-block font-semibold text-primary underline">
              Open the full story and its history
            </Link>
          </>
        ) : null
      }
      base={<ReportSummary report={report} onOpen={setOpenId} />}
    />
  );
}

function ReportSummary({ report, onOpen }: { report: PublicReport; onOpen: (id: string) => void }) {
  const { headline, broke, fixed, decisions, failed } = summariseReport(report);
  return (
    <>
      {report.isSample ? <SampleLabel /> : null}
      <p className="mt-4 font-semibold">
        Morning report for{" "}
        <Link href={`/projects/${report.projectId}`} className="text-primary underline">
          {report.projectName}
        </Link>
      </p>
      <h1 className="mt-2 text-4xl sm:text-5xl">{headline}</h1>
      <p className="mt-4 text-muted-foreground">
        {formatDate(report.startedAt)}, checked from{" "}
        <span className="font-mono text-sm">{formatTime(report.startedAt)}</span>
        {report.finishedAt ? (
          <>
            {" "}to <span className="font-mono text-sm">{formatTime(report.finishedAt)}</span>
          </>
        ) : null}{" "}
        UTC
      </p>
      {report.status === "failed" ? (
        <p className="mt-4 font-semibold text-problem">This run stopped early, so some checks may be missing.</p>
      ) : null}

      {decisions.length > 0 ? (
        <section>
          <h2 className="mt-8 text-[28px] leading-9">Decisions needed</h2>
          <ul className="mt-4 space-y-4">
            {decisions.map((story) => (
              <li key={story.id} className="border-l-4 border-primary pl-4">
                <p className="font-semibold">{story.headline}</p>
                <p className="text-muted-foreground">{decisionText(story)}</p>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <StoryList title="What broke" stories={broke} onOpen={onOpen} />
      <StoryList title="What was fixed" stories={fixed} onOpen={onOpen} />
      {broke.length === 0 && failed > 0 ? (
        <p className="mt-8 text-muted-foreground">
          The owner has not published a story about {failed === 1 ? "this failure" : "these failures"}.
        </p>
      ) : null}

      <h2 className="mt-8 text-[28px] leading-9">Checks</h2>
      {report.checks.length === 0 ? (
        <p className="mt-4 text-muted-foreground">No checks were recorded.</p>
      ) : (
        <ul className="mt-4 divide-y border-y">
          {report.checks.map((check) => (
            <li key={check.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-4">
              <span className="font-semibold">{check.step}</span>
              <span className="flex items-center gap-4">
                {check.durationMs !== null ? (
                  <span className="font-mono text-sm text-muted-foreground">{check.durationMs} ms</span>
                ) : null}
                <StatusBadge status={check.result} />
              </span>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function StoryList({
  title,
  stories,
  onOpen,
}: {
  title: string;
  stories: PublicStory[];
  onOpen: (id: string) => void;
}) {
  if (stories.length === 0) return null;
  const open = (event: MouseEvent, id: string) => {
    // Let people open the story page in a new tab as usual.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onOpen(id);
  };
  return (
    <section>
      <h2 className="mt-8 text-[28px] leading-9">{title}</h2>
      <ul className="mt-4 space-y-4">
        {stories.map((story) => (
          <li key={story.id}>
            <StoryLink story={story} onClick={(event) => open(event, story.id)} />
            {/* A printed page cannot open a story, so it shows the text. */}
            <p className="mt-2 hidden print:block">{story.text}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function StoryLink({ story, onClick }: { story: PublicStory; onClick?: (event: MouseEvent) => void }) {
  return (
    <Link
      href={`/stories/${story.id}`}
      onClick={onClick}
      className="flex items-center justify-between gap-4 rounded-lg border border-input p-4 transition-transform duration-[120ms] active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100"
    >
      <span className="min-w-0">
        <StatusBadge status={story.status} />
        <span className="mt-2 block text-xl font-bold">{story.headline}</span>
        {story.timesSeen > 1 ? (
          <span className="mt-1 block text-sm text-muted-foreground">
            Seen in {story.timesSeen} checks since {formatDate(story.firstSeen)}
          </span>
        ) : null}
      </span>
      <ChevronRightIcon aria-hidden="true" className="size-6 shrink-0 print:hidden" />
    </Link>
  );
}
