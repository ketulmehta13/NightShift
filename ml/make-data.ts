import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "@playwright/test";
import { describeProblem } from "@/lib/problems/describe-problem";
import { problemText } from "./problem-text";
import { sanitize } from "@/lib/reports/sanitize";
import { attemptStep } from "../worker/check/run-checks";
import { actionFaults, homeFaults, linkFaults, loginFaults, startFaultySite, stepFor, type Fault } from "./faulty-site";
import { projects } from "./projects";

const PARALLEL = 6;

/** Breaks each invented site in every way, runs the real check, and writes one labelled line per problem. */
async function main() {
  const jobs = projects.flatMap((project) => {
    const on = (faults: Fault[], targets: number) =>
      faults.flatMap((fault) => Array.from({ length: targets }, (_, target) => ({ project, fault, target })));
    return [...on(actionFaults, 3), ...on(linkFaults, 3), ...on(loginFaults, 1), ...on(homeFaults, 2)];
  });
  const screenshots = await mkdtemp(path.join(tmpdir(), "nightshift-ml-"));
  const browser = await chromium.launch();
  const lines = new Array<string>(jobs.length);
  let next = 0;
  const started = Date.now();
  const work = async (_: unknown, worker: number) => {
    while (next < jobs.length) {
      const index = next++;
      const { project, fault, target } = jobs[index]!;
      const step = stepFor(project, fault, target);
      const visit = async (planted: Fault) => {
        const site = await startFaultySite(project, planted, target);
        try {
          return sanitize(await attemptStep(browser, site.url, step, path.join(screenshots, `${worker}.png`)));
        } finally {
          site.stop();
        }
      };
      // The step must pass on the healthy site, or the label would be wrong.
      const healthy = await visit({ id: "none", group: "other" });
      if (!healthy.passed) throw new Error(`${project.name}, ${step.name}: the healthy site failed. ${healthy.error}`);
      // The same fault fails the same way each time, so one attempt is enough here.
      const attempt = await visit(fault);
      if (attempt.passed) throw new Error(`${project.name}, ${fault.id}: the check did not fail.`);
      const check = { step: step.name, result: "failed" as const, durationMs: attempt.durationMs, attempts: [attempt] };
      lines[index] = JSON.stringify({
        project: project.name,
        fault: fault.id,
        label: fault.group,
        rules: describeProblem(check).group,
        text: problemText(step.name, attempt),
      });
      if (index % 25 === 0) console.log(`${index} of ${jobs.length}, ${Math.round((Date.now() - started) / 1000)} s`);
    }
  };
  try {
    await Promise.all(Array.from({ length: PARALLEL }, work));
  } finally {
    await browser.close();
    await rm(screenshots, { recursive: true, force: true });
  }
  await writeFile("ml/problems.jsonl", `${lines.join("\n")}\n`);
  console.log(`Wrote ${lines.length} labelled problems.`);
}

main().catch((error: unknown) => {
  console.error(error);
  // Open test servers would keep a failed run alive.
  process.exit(1);
});
