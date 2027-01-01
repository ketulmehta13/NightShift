import { and, desc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/lib/db/client";
import { checks, fixes, problems, projects, runs, stories } from "@/lib/db/schema";
import { publicStorySchema, type PublicStory } from "@/lib/schemas/report";

/** The only way stories reach a visitor: public project, public text and a publish date. */
export async function loadPublicStories(db: Database, filter: SQL | undefined): Promise<PublicStory[]> {
  const rows = await db
    .select({
      id: stories.id,
      problemId: problems.id,
      headline: stories.headline,
      text: stories.publicText,
      group: problems.group,
      status: problems.status,
      firstSeen: problems.firstSeen,
      lastSeen: problems.lastSeen,
      fixedRunId: problems.fixedRunId,
      timesSeen: sql<number>`(select count(distinct ${checks.runId})::int from ${checks} where ${checks.problemId} = ${problems.id})`,
    })
    .from(stories)
    .innerJoin(problems, eq(stories.problemId, problems.id))
    .innerJoin(projects, eq(problems.projectId, projects.id))
    .where(
      and(eq(projects.isPublic, true), isNotNull(stories.publicText), isNotNull(stories.publishedAt), filter),
    )
    .orderBy(desc(problems.lastSeen), stories.id);
  if (rows.length === 0) return [];

  const fixRows = await db
    .select({
      problemId: fixes.problemId,
      attempts: fixes.attempts,
      outcome: fixes.outcome,
      prUrl: fixes.prUrl,
      proof: fixes.proof,
    })
    .from(fixes)
    .innerJoin(runs, eq(fixes.runId, runs.id))
    .where(inArray(fixes.problemId, rows.map((row) => row.problemId)))
    .orderBy(desc(runs.startedAt));

  return rows.map((row) =>
    publicStorySchema.parse({
      ...row,
      // The newest fix, because that is the one the owner decides about.
      fix: fixRows.find((fix) => fix.problemId === row.problemId) ?? null,
    }),
  );
}

export async function getPublicStory(db: Database, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [story] = await loadPublicStories(db, eq(stories.id, id));
  if (!story) return null;
  const nights = await db
    .selectDistinct({
      runId: runs.id,
      startedAt: runs.startedAt,
      projectId: projects.id,
      projectName: projects.name,
      isSample: projects.isSample,
    })
    .from(stories)
    .innerJoin(checks, eq(checks.problemId, stories.problemId))
    .innerJoin(runs, eq(checks.runId, runs.id))
    .innerJoin(projects, eq(runs.projectId, projects.id))
    .where(eq(stories.id, id))
    .orderBy(desc(runs.startedAt));
  const latest = nights[0];
  if (!latest) return null;
  const { projectId, projectName, isSample } = latest;
  return { story, projectId, projectName, isSample, nights: nights.map(({ runId, startedAt }) => ({ runId, startedAt })) };
}
export type PublicStoryPage = NonNullable<Awaited<ReturnType<typeof getPublicStory>>>;
