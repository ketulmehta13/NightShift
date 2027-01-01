import { and, desc, eq } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { projects, runs } from "@/lib/db/schema";

/** The newest public report from a real run. Samples do not count. */
export async function getLatestPublicRun(db: Database) {
  const [run] = await db
    .select({ runId: runs.id, projectId: projects.id, projectName: projects.name, startedAt: runs.startedAt })
    .from(runs)
    .innerJoin(projects, eq(runs.projectId, projects.id))
    .where(and(eq(projects.isPublic, true), eq(projects.isSample, false)))
    .orderBy(desc(runs.startedAt))
    .limit(1);
  return run ?? null;
}
