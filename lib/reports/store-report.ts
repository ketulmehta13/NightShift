import type { Database } from "@/lib/db/client";
import { checks, runs } from "@/lib/db/schema";
import { recordFixes } from "@/lib/problems/record-fixes";
import { recordProblems } from "@/lib/problems/record-problems";
import type { IncomingReport } from "@/lib/schemas/incoming-report";

/** Stores one cleaned night. Returns null when this GitHub run was stored before. */
export async function storeReport(
  db: Database,
  { projectId, githubRunId, report }: { projectId: string; githubRunId: string | null; report: IncomingReport },
): Promise<string | null> {
  const startedAt = new Date(report.startedAt);
  const [run] = await db
    .insert(runs)
    .values({ projectId, githubRunId, startedAt, finishedAt: new Date(report.finishedAt), status: report.status })
    .onConflictDoNothing({ target: runs.githubRunId })
    .returning({ id: runs.id });
  if (!run) return null;

  if (report.checks.length > 0) {
    await db.insert(checks).values(
      report.checks.map((check, position) => ({
        runId: run.id,
        position,
        step: check.step,
        result: check.result,
        attempts: check.attempts.length,
        durationMs: check.durationMs,
        details: { attempts: check.attempts },
      })),
    );
  }
  await recordProblems(db, { projectId, runId: run.id, startedAt, checks: report.checks });
  await recordFixes(db, run.id, report.fixes ?? []);
  return run.id;
}
