import { and, desc, eq, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/lib/db/client";
import { checks, fixes, problems, projects, runs, stories } from "@/lib/db/schema";
import { isVisibleTo, type Viewer } from "@/lib/projects/visibility";
import { publicStorySchema, type PublicStory } from "@/lib/schemas/report";

/**
 * The only way stories reach a page. Visitors need a public project, a public text and a
 * publish date. The project's owner sees every story, with the private text.
 */
export async function loadStories(db: Database, filter: SQL | undefined, viewer: Viewer = null): Promise<PublicStory[]> {
  const isPublished = and(eq(projects.isPublic, true), isNotNull(stories.publicText), isNotNull(stories.publishedAt))!;
  const isOwner = viewer ? sql<boolean>`coalesce(${projects.ownerId} = ${viewer}, false)` : sql<boolean>`false`;
  const rows = await db
    .select({
      id: stories.id,
      problemId: problems.id,
      headline: stories.headline,
      isOwner,
      isPublished: sql<boolean>`(${isPublished})`,
      text: sql<string>`case when ${isOwner} then ${stories.privateText} else ${stories.publicText} end`,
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
    .where(and(or(isPublished, isOwner), filter))
    .orderBy(desc(problems.lastSeen), stories.id);
  if (rows.length === 0) return [];

  const fixRows = await db
    .select({
      problemId: fixes.problemId,
      attempts: fixes.attempts,
      outcome: fixes.outcome,
      prUrl: fixes.prUrl,
      proof: fixes.proof,
      summary: fixes.summary,
      diff: fixes.diff,
    })
    .from(fixes)
    .innerJoin(runs, eq(fixes.runId, runs.id))
    .where(inArray(fixes.problemId, rows.map((row) => row.problemId)))
    .orderBy(desc(runs.startedAt));

  return rows.map((row) => {
    // The newest fix, because that is the one the owner decides about.
    const fix = fixRows.find((item) => item.problemId === row.problemId) ?? null;
    return publicStorySchema.parse({
      ...row,
      fix,
      ownerOnly: row.isOwner ? { isPublished: row.isPublished, summary: fix?.summary ?? null, diff: fix?.diff ?? null } : null,
    });
  });
}

export async function getStory(db: Database, id: string, viewer: Viewer = null) {
  if (!z.uuid().safeParse(id).success) return null;
  const [story] = await loadStories(db, eq(stories.id, id), viewer);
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
    .where(and(eq(stories.id, id), isVisibleTo(viewer)))
    .orderBy(desc(runs.startedAt));
  const latest = nights[0];
  if (!latest) return null;
  const { projectId, projectName, isSample } = latest;
  return { story, projectId, projectName, isSample, nights: nights.map(({ runId, startedAt }) => ({ runId, startedAt })) };
}
export type StoryPageData = NonNullable<Awaited<ReturnType<typeof getStory>>>;
