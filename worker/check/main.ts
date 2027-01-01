import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { chromium } from "@playwright/test";
import { incomingReportSchema, type IncomingReport } from "@/lib/schemas/incoming-report";
import config from "@/nightshift.config";
import { runChecks } from "./run-checks";

const OUTPUT_DIR = "nightshift-output";

/** A broken site is a result, not a crash, so it still exits normally with a report. */
async function main() {
  const startedAt = new Date().toISOString();
  let checks: IncomingReport["checks"] = [];
  let status: IncomingReport["status"] = "completed";

  const browser = await chromium.launch();
  try {
    checks = await runChecks(browser, config, `${OUTPUT_DIR}/screenshots`);
  } catch (error) {
    status = "failed";
    console.error("The checks stopped early:", error);
  } finally {
    await browser.close();
  }

  const report = incomingReportSchema.parse({
    version: 1,
    status,
    startedAt,
    finishedAt: new Date().toISOString(),
    checks,
  });
  await mkdir(OUTPUT_DIR, { recursive: true });
  await writeFile(`${OUTPUT_DIR}/report.json`, JSON.stringify(report));

  const lines = checks.map((c) => `- ${c.step}: **${c.result}**, ${c.durationMs} ms, ${c.attempts.length} attempt(s)`);
  const summary = [`## Checked ${config.url}`, "", ...lines, ""].join("\n");
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
