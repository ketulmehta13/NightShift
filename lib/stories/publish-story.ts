import { desc, eq, inArray } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { fixes, problems, projects, runs, stories } from "@/lib/db/schema";

export async function listStories(db: Database) {
  const rows = await db
    .select({
      id: stories.id,
      problemId: problems.id,
      project: projects.name,
      headline: stories.headline,
      status: problems.status,
      publishedAt: stories.publishedAt,
      privateText: stories.privateText,
    })
    .from(stories)
    .innerJoin(problems, eq(stories.problemId, problems.id))
    .innerJoin(projects, eq(problems.projectId, projects.id))
    .orderBy(desc(problems.lastSeen));
  if (rows.length === 0) return [];
  const tried = await db
    .select({ problemId: fixes.problemId, summary: fixes.summary, diff: fixes.diff, prUrl: fixes.prUrl })
    .from(fixes)
    .innerJoin(runs, eq(fixes.runId, runs.id))
    .where(inArray(fixes.problemId, rows.map((row) => row.problemId)))
    .orderBy(desc(runs.startedAt));
  return rows.map((row) => {
    const fix = tried.find((item) => item.problemId === row.problemId);
    return { ...row, fixSummary: fix?.summary ?? null, diff: fix?.diff ?? null, prUrl: fix?.prUrl ?? null };
  });
}

export async function publishStory(db: Database, id: string): Promise<void> {
  const [story] = await db
    .select({ group: problems.group, status: problems.status, text: stories.publicText, isPublic: projects.isPublic })
    .from(stories)
    .innerJoin(problems, eq(stories.problemId, problems.id))
    .innerJoin(projects, eq(problems.projectId, projects.id))
    .where(eq(stories.id, id));
  if (!story) throw new Error("There is no story with this ID.");
  if (!story.text) throw new Error("This story has no public text.");
  if (!story.isPublic) throw new Error("This project is private, so its stories cannot be public.");
  // Login faults can be security problems, which must not be public until fixed.
  if (story.group === "login" && story.status !== "fixed") {
    throw new Error("A login problem can only be published after it is fixed.");
  }
  await db.update(stories).set({ publishedAt: new Date() }).where(eq(stories.id, id));
}

export async function unpublishStory(db: Database, id: string): Promise<void> {
  const rows = await db.update(stories).set({ publishedAt: null }).where(eq(stories.id, id)).returning({ id: stories.id });
  if (rows.length === 0) throw new Error("There is no story with this ID.");
}
