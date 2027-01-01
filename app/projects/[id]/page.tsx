import { TriangleAlertIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";
import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";
import { SpeedChart } from "@/components/project/speed-chart";
import { StoryLink } from "@/components/report/report-view";
import { SampleLabel } from "@/components/report/sample-label";
import { StatusBadge } from "@/components/report/status-badge";
import { getViewerId } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db/client";
import { formatDate, formatTime } from "@/lib/format";
import { NIGHTS_TO_LEARN } from "@/lib/speed/detect-slow";
import { getProject, hasMissedTwoNights, type ProjectData } from "@/lib/projects/get-project";

type Props = { params: Promise<{ id: string }> };

const loadProject = cache(async (id: string) => getProject(getDb(), id, await getViewerId()));

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const project = await loadProject((await params).id);
  if (!project) return { title: "Project not found" };
  return {
    title: `${project.name}${project.isSample ? " (sample)" : ""}`,
    description: `Night check history, speed and past problems of ${project.name}.`,
  };
}

export default async function ProjectPage({ params }: Props) {
  const project = await loadProject((await params).id);
  if (!project) notFound();
  await connection();
  const missedNights = !project.isSample && hasMissedTwoNights(project.history[0]?.startedAt, new Date());
  const host = new URL(project.url).host;

  return (
    <LayerStack>
      <section className={layerClass}>
        {project.isSample ? (
          <div className="mb-4">
            <SampleLabel />
          </div>
        ) : null}
        <h1 className="text-4xl sm:text-5xl">{project.name}</h1>
        <p className="mt-4 font-mono text-sm break-all">
          {project.isSample ? (
            host
          ) : (
            <a href={project.url} className="text-primary underline">
              {host}
            </a>
          )}
        </p>
        {project.isOwner ? (
          <p className="mt-4">
            {project.isPublic ? "This project is public." : "This project is private. Only you can see it."}{" "}
            <Link href={`/projects/${project.id}/settings`} className="text-primary underline">
              Settings
            </Link>
          </p>
        ) : null}
        {missedNights ? (
          <p className="mt-6 flex gap-2 rounded-lg border border-problem p-4">
            <TriangleAlertIcon aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-problem" />
            <span>
              <strong>No check for two nights.</strong> GitHub may have paused the schedule. The owner can turn it
              back on from the Actions page of the repository.
            </span>
          </p>
        ) : null}

        <h2 className="mt-8 text-[28px] leading-9">Problems</h2>
        {project.stories.length === 0 ? (
          <p className="mt-4 text-muted-foreground">No stories have been published.</p>
        ) : (
          <ul className="mt-4 space-y-4">
            {project.stories.map((story) => (
              <li key={story.id}>
                <StoryLink story={story} />
              </li>
            ))}
          </ul>
        )}

        <h2 className="mt-8 text-[28px] leading-9">Speed</h2>
        <p className="mt-2 text-muted-foreground">
          How long each step took when it passed. Time includes the whole step, not only one page.
        </p>
        {project.speed.length === 0 ? (
          <p className="mt-4 text-muted-foreground">No checks have run yet.</p>
        ) : (
          <div className="mt-4 space-y-8">
            {project.speed.map(({ step, points }) => (
              <div key={step}>
                <SpeedChart step={step} points={points} />
                {points.length < NIGHTS_TO_LEARN ? (
                  <p className="mt-2 text-sm text-muted-foreground">
                    <strong>Learning.</strong> {points.length} of {NIGHTS_TO_LEARN} nights measured. After that, unusually
                    slow nights are reported.
                  </p>
                ) : null}
              </div>
            ))}
          </div>
        )}

        <h2 className="mt-8 text-[28px] leading-9">Recent checks</h2>
        {project.history.length === 0 ? (
          <p className="mt-4 text-muted-foreground">No checks have run yet.</p>
        ) : (
          <ul className="mt-4 divide-y border-y">
            {project.history.map((run) => (
              <li key={run.id} className="flex flex-wrap items-center justify-between gap-x-4 py-2">
                <Link href={`/reports/${run.id}`} className="flex min-h-12 items-center text-primary underline">
                  {formatDate(run.startedAt)}, {formatTime(run.startedAt)} UTC
                </Link>
                <RunResult run={run} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </LayerStack>
  );
}

function RunResult({ run }: { run: ProjectData["history"][number] }) {
  if (run.status === "running") return <span className="text-sm font-semibold">Running</span>;
  if (run.status === "failed" || run.total === 0) return <StatusBadge status="stopped" />;
  const status = run.failed > 0 ? "failed" : run.unstable > 0 ? "unstable" : "passed";
  const amount = run.failed || run.unstable || run.total;
  return (
    <span className="flex items-center gap-2 text-sm">
      <span className="text-muted-foreground">
        {amount} of {run.total}
      </span>
      <StatusBadge status={status} />
    </span>
  );
}
