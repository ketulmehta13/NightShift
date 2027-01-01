import { desc, eq } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { problems, projects, stories } from "@/lib/db/schema";

export async function listStories(db: Database) {
  return db
    .select({
      id: stories.id,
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
