import { and, eq, inArray, lt, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { checks, problems, stories } from "@/lib/db/schema";
import type { IncomingReport } from "@/lib/schemas/incoming-report";
import { findSlowSteps } from "@/lib/speed/find-slow-steps";
import { describeProblem, describeSlowStep } from "./describe-problem";

type Input = {
  projectId: string;
  runId: string;
  startedAt: Date;
  checks: IncomingReport["checks"];
};

/** Turns failed checks into problems, and notices when an old problem is gone. */
export async function recordProblems(db: Database, input: Input): Promise<void> {
  const { projectId, runId, startedAt } = input;

  // Unstable checks are shown in the report but are not problems.
  const found = [
    ...input.checks
      .filter((check) => check.result === "failed")
      .map((check) => ({ step: check.step, ...describeProblem(check) })),
    ...(await findSlowSteps(db, input)).map(({ step, durationMs, usualMs }) => ({
      step,
      ...describeSlowStep(step, durationMs, usualMs),
    })),
  ];
  for (const { step, headline, publicText, privateText, ...details } of found) {
    const [problem] = await db
      .insert(problems)
      .values({ projectId, ...details, firstSeen: startedAt, lastSeen: startedAt })
      .onConflictDoUpdate({
        target: [problems.projectId, problems.fingerprint],
        set: {
          firstSeen: sql`least(${problems.firstSeen}, excluded.first_seen)`,
          lastSeen: sql`greatest(${problems.lastSeen}, excluded.last_seen)`,
          // A fixed problem that comes back is open again. Other states stay.
          status: sql`case when ${problems.status} = 'fixed' then 'open'::problem_status else ${problems.status} end`,
          fixedRunId: null,
        },
      })
      .returning({ id: problems.id });
    await db
      .update(checks)
      .set({ problemId: problem!.id })
      .where(and(eq(checks.runId, runId), eq(checks.step, step)));
    // New stories are private: they get no publish date until the owner sets one.
    await db
      .insert(stories)
      .values({ runId, problemId: problem!.id, headline, publicText, privateText })
      .onConflictDoNothing({ target: stories.problemId });
  }

  await markFixedProblems(db, input);
}

/** A problem is fixed when every step that ever showed it has passed tonight. */
async function markFixedProblems(db: Database, { projectId, runId, startedAt, checks: results }: Input) {
  const passed = new Set(results.filter((item) => item.result === "passed").map((item) => item.step));
  const rows = await db
    .selectDistinct({ id: problems.id, step: checks.step })
    .from(problems)
    .innerJoin(checks, eq(checks.problemId, problems.id))
    .where(
      and(
        eq(problems.projectId, projectId),
        inArray(problems.status, ["open", "fix_proposed"]),
        lt(problems.lastSeen, startedAt),
      ),
    );
  const stillThere = new Set(rows.filter((row) => !passed.has(row.step)).map((row) => row.id));
  const fixed = [...new Set(rows.map((row) => row.id))].filter((id) => !stillThere.has(id));
  if (fixed.length > 0) {
    await db.update(problems).set({ status: "fixed", fixedRunId: runId }).where(inArray(problems.id, fixed));
  }
}
