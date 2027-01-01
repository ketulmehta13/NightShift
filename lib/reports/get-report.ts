import { and, asc, eq, isNotNull } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/lib/db/client";
import { checks, fixes, problems, projects, runs, stories } from "@/lib/db/schema";
import { publicReportSchema, type PublicReport } from "@/lib/schemas/report";

/**
 * Loads a report for any visitor. Returns null for an unknown run and for a
 * private project alike, so the answer never reveals that a private run exists.
 */
export async function getPublicReport(db: Database, runId: string): Promise<PublicReport | null> {
  if (!z.uuid().safeParse(runId).success) return null;

  const [run] = await db
    .select({
      runId: runs.id,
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

  const [checkRows, storyRows] = await Promise.all([
    db
      .select({
        id: checks.id,
        step: checks.step,
        result: checks.result,
        attempts: checks.attempts,
        durationMs: checks.durationMs,
      })
      .from(checks)
      .where(eq(checks.runId, runId))
      .orderBy(asc(checks.step)),
    db
      .select({
        id: stories.id,
        headline: stories.headline,
        text: stories.publicText,
        group: problems.group,
        status: problems.status,
        fixId: fixes.id,
        attempts: fixes.attempts,
        outcome: fixes.outcome,
        prUrl: fixes.prUrl,
        proof: fixes.proof,
      })
      .from(stories)
      .leftJoin(problems, eq(stories.problemId, problems.id))
      .leftJoin(fixes, and(eq(fixes.problemId, problems.id), eq(fixes.runId, stories.runId)))
      .where(
        and(
          eq(stories.runId, runId),
          isNotNull(stories.publicText),
          isNotNull(stories.publishedAt),
        ),
      )
      .orderBy(asc(stories.publishedAt), asc(stories.id)),
  ]);

  return publicReportSchema.parse({
    ...run,
    checks: checkRows,
    stories: storyRows.map(({ fixId, attempts, outcome, prUrl, proof, ...story }) => ({
      ...story,
      fix: fixId ? { attempts, outcome, prUrl, proof } : null,
    })),
  });
}
