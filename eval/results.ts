import { z } from "zod";
import { judgeSpeed } from "@/lib/speed/detect-slow";
import { bugs, type BugKind } from "./bugs";

const stepSchema = z.object({ step: z.string(), result: z.string(), durationMs: z.number() });

export const resultsSchema = z.object({
  /** When the checks for finding bugs last ran. */
  checkedAt: z.string().nullable(),
  healthy: z.array(z.object({ run: z.number(), steps: z.array(stepSchema) })),
  found: z.array(
    z.object({
      id: z.string(),
      steps: z.array(stepSchema),
      /** The kind given to the first failed step, by the rules and by the model. Null when no step failed. */
      named: z.object({ rules: z.string(), model: z.string() }).nullable(),
    }),
  ),
  fixes: z.array(
    z.object({
      id: z.string(),
      measuredAt: z.string(),
      model: z.string().nullable(),
      outcome: z.enum(["proposed", "suggestion", "not_fixed"]),
      /** Null when there was no fix to test. */
      hiddenTestsPass: z.boolean().nullable(),
      attempts: z.number(),
      requests: z.number(),
      tokens: z.number(),
      seconds: z.number(),
      summary: z.string(),
    }),
  ),
});
export type Results = z.infer<typeof resultsSchema>;
export const emptyResults: Results = { checkedAt: null, healthy: [], found: [], fixes: [] };

type Steps = z.infer<typeof stepSchema>[];

/** The steps the nightly report would show as a problem. */
export function findAlarms(steps: Steps, otherNights: Steps[]): string[] {
  return steps.flatMap(({ step, result, durationMs }) => {
    if (result === "failed") return [step];
    const earlier = otherNights.flatMap((night) => night.filter((s) => s.step === step && s.result === "passed"));
    return result === "passed" && judgeSpeed(durationMs, earlier.map((s) => s.durationMs)).kind === "slow" ? [step] : [];
  });
}

export function summarise(results: Results, split: "development" | "test") {
  const chosen = bugs.filter((bug) => bug.split === split);
  const nights = results.healthy.map((run) => run.steps);
  const isFound = (id: string) => {
    const run = results.found.find((item) => item.id === id);
    return run !== undefined && findAlarms(run.steps, nights).length > 0;
  };
  const fixes = results.fixes.filter((fix) => chosen.some((bug) => bug.id === fix.id));
  const passed = fixes.filter((fix) => fix.hiddenTestsPass === true);
  const bad = fixes.filter((fix) => fix.hiddenTestsPass === false);
  const withAi = fixes.filter((fix) => fix.requests > 0);
  const average = (pick: (fix: Results["fixes"][number]) => number) =>
    withAi.length === 0 ? null : Math.round(withAi.reduce((sum, fix) => sum + pick(fix), 0) / withAi.length);

  return {
    bugs: chosen.length,
    checked: chosen.filter((bug) => results.found.some((item) => item.id === bug.id)).length,
    found: chosen.filter((bug) => isFound(bug.id)).length,
    missed: chosen.filter((bug) => !isFound(bug.id)).map((bug) => bug.id),
    healthyRuns: nights.length,
    /** Each healthy night is compared with all the others. */
    wrongAlarms: nights.filter((night) => findAlarms(night, nights.filter((other) => other !== night)).length > 0).length,
    fixesMeasured: fixes.length,
    fixed: passed.length,
    fixedAtFirstAttempt: passed.filter((fix) => fix.attempts === 1).length,
    allowedAsPullRequest: passed.filter((fix) => fix.outcome === "proposed").length,
    badFixes: bad.length,
    badPullRequests: bad.filter((fix) => fix.outcome === "proposed").length,
    averageTokens: average((fix) => fix.tokens),
    averageRequests: withAi.length === 0 ? null : withAi.reduce((sum, fix) => sum + fix.requests, 0) / withAi.length,
    averageSeconds: average((fix) => fix.seconds),
    byKind: (["api", "interface", "login", "link", "slow"] as BugKind[]).map((kind) => {
      const ids = chosen.filter((bug) => bug.kind === kind).map((bug) => bug.id);
      return {
        kind,
        bugs: ids.length,
        found: ids.filter(isFound).length,
        fixesMeasured: fixes.filter((fix) => ids.includes(fix.id)).length,
        fixed: passed.filter((fix) => ids.includes(fix.id)).length,
      };
    }),
  };
}
const groupOfKind: Record<BugKind, string> = {
  api: "api_error", interface: "interface_error", login: "login", link: "broken_link", slow: "slow_page",
};

/** How often each method names the planted kind, on all bugs that made a step fail. */
export function countRightNames(results: Results) {
  const named = results.found.flatMap(({ id, named }) => {
    const bug = bugs.find((item) => item.id === id);
    return bug && named ? [{ ...named, right: groupOfKind[bug.kind] }] : [];
  });
  return {
    total: named.length,
    rules: named.filter((item) => item.rules === item.right).length,
    model: named.filter((item) => item.model === item.right).length,
  };
}
export type Summary = ReturnType<typeof summarise>;
