import { and, asc, eq, inArray, or } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/lib/db/client";
import { checks, problems, projects, runs } from "@/lib/db/schema";
import { publicReportSchema, type PublicReport } from "@/lib/schemas/report";
import { loadPublicStories } from "@/lib/stories/public-stories";

/**
 * Loads a report for any visitor. Returns null for an unknown run and for a
 * private project alike, so the answer never reveals that a private run exists.
 */
export async function getPublicReport(db: Database, runId: string): Promise<PublicReport | null> {
  if (!z.uuid().safeParse(runId).success) return null;

  const [run] = await db
    .select({
      runId: runs.id,
      projectId: projects.id,
      projectName: projects.name,
      isSample: projects.isSample,
      status: runs.status,
      startedAt: runs.startedAt,
      finishedAt: runs.finishedAt,
    })
    .from(runs)
    .innerJoin(projects, eq(runs.projectId, projects.id))
    .where(and(eq(runs.id, runId), eq(projects.isPublic, true)));
  if (!run) return null;

  const checkRows = await db
    .select({
      id: checks.id,
      problemId: checks.problemId,
      step: checks.step,
      result: checks.result,
      attempts: checks.attempts,
      durationMs: checks.durationMs,
    })
    .from(checks)
    .where(eq(checks.runId, runId))
    .orderBy(asc(checks.position), asc(checks.step));
  const seen = checkRows.flatMap((check) => check.problemId ?? []);

  return publicReportSchema.parse({
    ...run,
    checks: checkRows,
    stories: await loadPublicStories(
      db,
      or(eq(problems.fixedRunId, runId), seen.length > 0 ? inArray(problems.id, seen) : undefined),
    ),
  });
}
