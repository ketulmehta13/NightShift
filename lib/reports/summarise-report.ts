import type { PublicReport, PublicStory } from "@/lib/schemas/report";

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** What a reader needs first: what broke, what was fixed and what needs a decision. */
export function summariseReport(report: PublicReport) {
  const fixed = report.stories.filter((story) => story.fixedRunId === report.runId);
  const broke = report.stories.filter((story) => story.fixedRunId !== report.runId);
  const decisions = broke.filter((story) => story.status === "open" || story.status === "fix_proposed");
  const failed = report.checks.filter((check) => check.result === "failed").length;
  const unstable = report.checks.filter((check) => check.result === "unstable").length;

  let headline = "Nothing broke";
  if (broke.length === 1) headline = broke[0]!.headline;
  else if (broke.length > 1) headline = `${broke.length} problems were found`;
  else if (failed > 0) headline = `${count(failed, "check", "checks")} failed`;
  else if (report.status === "running") headline = "This check is still running";
  else if (report.status === "failed" || report.checks.length === 0) headline = "The check did not finish";
  else if (fixed.length > 0) headline = `${count(fixed.length, "problem is", "problems are")} fixed`;
  else if (unstable > 0) headline = `Nothing broke, but ${count(unstable, "check was", "checks were")} unstable`;

  return { headline, broke, fixed, decisions, failed };
}

export function decisionText(story: PublicStory): string {
  return story.status === "fix_proposed"
    ? "A tested fix is ready. Review it and decide whether to merge it."
    : "No fix has been proposed yet. Someone needs to look into the cause.";
}
