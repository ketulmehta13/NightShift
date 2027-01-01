import { and, eq } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { checks, fixes, problems } from "@/lib/db/schema";
import type { IncomingFix } from "@/lib/schemas/incoming-report";

/** Saves what happened when a fix was tried. Runs after the night's problems are saved. */
export async function recordFixes(db: Database, runId: string, results: IncomingFix[]): Promise<void> {
  for (const { step, ...fix } of results) {
    const [check] = await db
      .select({ problemId: checks.problemId })
      .from(checks)
      .where(and(eq(checks.runId, runId), eq(checks.step, step)));
    if (!check?.problemId) continue;
    await db.insert(fixes).values({ runId, problemId: check.problemId, ...fix }).onConflictDoNothing();
    if (fix.outcome === "pull_request") {
      await db.update(problems).set({ status: "fix_proposed" }).where(eq(problems.id, check.problemId));
    }
  }
}
