import { and, desc, eq, inArray, isNotNull, lt } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { checks, runs } from "@/lib/db/schema";
import type { IncomingReport } from "@/lib/schemas/incoming-report";
import { judgeSpeed } from "./detect-slow";

const MAX_NIGHTS = 30;
type Input = { projectId: string; startedAt: Date; checks: IncomingReport["checks"] };

/** Steps that passed tonight but took unusually long. */
export async function findSlowSteps(db: Database, { projectId, startedAt, checks: results }: Input) {
  const passed = results.filter((check) => check.result === "passed");
  if (passed.length === 0) return [];
  const earlier = await db
    .select({ step: checks.step, durationMs: checks.durationMs })
    .from(checks)
    .innerJoin(runs, eq(checks.runId, runs.id))
    .where(
      and(
        eq(runs.projectId, projectId),
        lt(runs.startedAt, startedAt),
        eq(checks.result, "passed"),
        isNotNull(checks.durationMs),
        inArray(checks.step, passed.map((check) => check.step)),
      ),
    )
    .orderBy(desc(runs.startedAt))
    .limit(MAX_NIGHTS * passed.length);
  return passed.flatMap(({ step, durationMs }) => {
    const times = earlier.flatMap((row) => (row.step === step ? [row.durationMs!] : [])).slice(0, MAX_NIGHTS);
    const verdict = judgeSpeed(durationMs, times);
    return verdict.kind === "slow" ? [{ step, durationMs, usualMs: verdict.usualMs }] : [];
  });
}
