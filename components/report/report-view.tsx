"use client";

import { ChevronRightIcon } from "lucide-react";
import { useCallback, useState } from "react";
import { LayeredCard } from "@/components/layers/layered-card";
import { SampleLabel } from "@/components/report/sample-label";
import { StatusBadge } from "@/components/report/status-badge";
import { StoryCard } from "@/components/report/story-card";
import { formatDate, formatTime } from "@/lib/format";
import type { PublicReport } from "@/lib/schemas/report";

export function ReportView({ report }: { report: PublicReport }) {
  const [openId, setOpenId] = useState<string | null>(null);
  const close = useCallback(() => setOpenId(null), []);
  const openStory = report.stories.find((story) => story.id === openId);

  return (
    <LayeredCard
      onClose={close}
      detailLabel={openStory ? `Story: ${openStory.headline}` : "Story"}
      detail={openStory ? <StoryCard story={openStory} isSample={report.isSample} /> : null}
      base={<ReportSummary report={report} onOpen={setOpenId} />}
    />
  );
}

function emptyStoriesText({ status, checks }: PublicReport) {
  if (status === "completed" && checks.length > 0 && checks.every((check) => check.result === "passed")) {
    return "Nothing broke. Every check passed.";
  }
  return "No story has been published for this night. The checks below show what happened.";
}

function ReportSummary({ report, onOpen }: { report: PublicReport; onOpen: (id: string) => void }) {
  return (
    <>
      {report.isSample ? <SampleLabel /> : null}
      <h1 className="mt-4 text-4xl sm:text-5xl">Morning report for {report.projectName}</h1>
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
      ) : report.status === "running" ? (
        <p className="mt-4 font-semibold">This run has not finished yet.</p>
      ) : null}

      <h2 className="mt-8 text-[28px] leading-9">Stories</h2>
      {report.stories.length === 0 ? (
        <p className="mt-4 text-muted-foreground">{emptyStoriesText(report)}</p>
      ) : (
        <ul className="mt-4 space-y-4">
          {report.stories.map((story) => (
            <li key={story.id}>
              <button
                type="button"
                onClick={() => onOpen(story.id)}
                className="flex w-full cursor-pointer items-center justify-between gap-4 rounded-lg border border-input p-4 text-left transition-transform duration-[120ms] active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100"
              >
                <span className="min-w-0">
                  {story.status ? <StatusBadge status={story.status} /> : null}
                  <span className="mt-2 block text-xl font-bold">{story.headline}</span>
                </span>
                <ChevronRightIcon aria-hidden="true" className="size-6 shrink-0" />
              </button>
            </li>
          ))}
        </ul>
      )}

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
