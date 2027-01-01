import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/lib/db/client";
import { checks, problems, projects, runs } from "@/lib/db/schema";
import { isVisibleTo, type Viewer } from "./visibility";
import { loadStories } from "@/lib/stories/load-stories";

const MAX_RUNS = 30;

export async function getProject(db: Database, id: string, viewer: Viewer = null) {
  if (!z.uuid().safeParse(id).success) return null;
  const [found] = await db
    .select({ id: projects.id, name: projects.name, url: projects.url, isSample: projects.isSample, isPublic: projects.isPublic, ownerId: projects.ownerId })
    .from(projects)
    .where(and(eq(projects.id, id), isVisibleTo(viewer)));
  if (!found) return null;
  const { ownerId, ...project } = found;

  const [runRows, stories] = await Promise.all([
    db
      .select({ id: runs.id, startedAt: runs.startedAt, status: runs.status })
      .from(runs)
      .where(eq(runs.projectId, id))
      .orderBy(desc(runs.startedAt))
      .limit(MAX_RUNS),
    loadStories(db, eq(problems.projectId, id), viewer),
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

  return { ...project, isOwner: viewer !== null && ownerId === viewer, history, speed, stories };
}
export type ProjectData = NonNullable<Awaited<ReturnType<typeof getProject>>>;

/** GitHub can pause schedules, so two missed nights deserve a warning. */
export function hasMissedTwoNights(lastRun: Date | undefined, now: Date): boolean {
  return lastRun !== undefined && now.getTime() - lastRun.getTime() > 2 * 24 * 60 * 60 * 1000;
}
