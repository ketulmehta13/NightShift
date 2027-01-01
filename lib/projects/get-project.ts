import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/lib/db/client";
import { checks, problems, projects, runs } from "@/lib/db/schema";
import { loadPublicStories } from "@/lib/stories/public-stories";

const MAX_RUNS = 30;

export async function getPublicProject(db: Database, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [project] = await db
    .select({ id: projects.id, name: projects.name, url: projects.url, isSample: projects.isSample })
    .from(projects)
    .where(and(eq(projects.id, id), eq(projects.isPublic, true)));
  if (!project) return null;

  const [runRows, stories] = await Promise.all([
    db
      .select({ id: runs.id, startedAt: runs.startedAt, status: runs.status })
      .from(runs)
      .where(eq(runs.projectId, id))
      .orderBy(desc(runs.startedAt))
      .limit(MAX_RUNS),
    loadPublicStories(db, eq(problems.projectId, id)),
  ]);
  const checkRows = runRows.length
    ? await db
        .select({ runId: checks.runId, step: checks.step, result: checks.result, durationMs: checks.durationMs })
        .from(checks)
        .where(inArray(checks.runId, runRows.map((run) => run.id)))
        .orderBy(asc(checks.position), asc(checks.step))
    : [];

  const history = runRows.map((run) => {
    const results = checkRows.filter((check) => check.runId === run.id).map((check) => check.result);
    return {
      ...run,
      total: results.length,
      failed: results.filter((result) => result === "failed").length,
      unstable: results.filter((result) => result === "unstable").length,
    };
  });

  // Only passed checks count: a failed step's time says nothing about speed.
  const oldestFirst = [...runRows].reverse();
  const speed = [...new Set(checkRows.map((check) => check.step))].map((step) => ({
    step,
    points: oldestFirst.flatMap((run) => {
      const check = checkRows.find((row) => row.runId === run.id && row.step === step);
      return check?.result === "passed" && check.durationMs !== null
        ? [{ runId: run.id, startedAt: run.startedAt, durationMs: check.durationMs }]
        : [];
    }),
  }));

  return { ...project, history, speed, stories };
}
export type PublicProject = NonNullable<Awaited<ReturnType<typeof getPublicProject>>>;

/** GitHub can pause schedules, so two missed nights deserve a warning. */
export function hasMissedTwoNights(lastRun: Date | undefined, now: Date): boolean {
  return lastRun !== undefined && now.getTime() - lastRun.getTime() > 2 * 24 * 60 * 60 * 1000;
}
