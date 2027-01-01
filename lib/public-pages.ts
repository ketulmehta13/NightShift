import { and, desc, eq, isNotNull } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { problems, projects, runs, stories } from "@/lib/db/schema";

const MAX_REPORTS = 1000;

/** Public pages with real results, for search engines. Samples are left out. */
export async function listPublicPages(db: Database) {
  const isListed = and(eq(projects.isPublic, true), eq(projects.isSample, false));
  const [projectRows, runRows, storyRows] = await Promise.all([
    db.select({ id: projects.id }).from(projects).where(isListed),
    db
      .select({ id: runs.id, startedAt: runs.startedAt })
      .from(runs)
      .innerJoin(projects, eq(runs.projectId, projects.id))
      .where(isListed)
      .orderBy(desc(runs.startedAt))
      .limit(MAX_REPORTS),
    db
      .select({ id: stories.id, lastSeen: problems.lastSeen })
      .from(stories)
      .innerJoin(problems, eq(stories.problemId, problems.id))
      .innerJoin(projects, eq(problems.projectId, projects.id))
      .where(and(isListed, isNotNull(stories.publicText), isNotNull(stories.publishedAt))),
  ]);
  return [
    { path: "/" },
    { path: "/check" },
    { path: "/city" },
    { path: "/connect" },
    { path: "/how-we-measure" },
    ...projectRows.map(({ id }) => ({ path: `/projects/${id}` })),
    ...storyRows.map(({ id, lastSeen }) => ({ path: `/stories/${id}`, lastModified: lastSeen })),
    ...runRows.map(({ id, startedAt }) => ({ path: `/reports/${id}`, lastModified: startedAt })),
  ];
}
