import { appendFile, mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { incomingReportSchema, type IncomingReport } from "@/lib/schemas/incoming-report";
import { loadConfig } from "./load-config";
import { runChecks } from "./run-checks";

const { values: options } = parseArgs({
  options: {
    config: { type: "string", default: "nightshift.config.ts" },
    out: { type: "string", default: "nightshift-output" },
    /** Runs one step only, against another address. Used to test a fix. */
    step: { type: "string" },
    url: { type: "string" },
  },
});

/** A broken site is a result, not a crash, so it still exits normally with a report. */
async function main() {
  const loaded = await loadConfig(options.config);
  const config = {
    ...loaded,
    url: options.url ?? loaded.url,
    steps: options.step ? loaded.steps.filter((step) => step.name === options.step) : loaded.steps,
  };
  const startedAt = new Date().toISOString();
  let checks: IncomingReport["checks"] = [];
  let status: IncomingReport["status"] = "completed";

  const browser = await chromium.launch();
  try {
    checks = await runChecks(browser, config, path.join(options.out, "screenshots"));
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
  await mkdir(options.out, { recursive: true });
  await writeFile(path.join(options.out, "report.json"), JSON.stringify(report));

  const lines = checks.map((c) => `- ${c.step}: **${c.result}**, ${c.durationMs} ms, ${c.attempts.length} attempt(s)`);
  const summary = [`## Checked ${config.url}`, "", ...lines, ""].join("\n");
  console.log(summary);
  if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, summary);
  if (process.env.GITHUB_OUTPUT) {
    const fixable = loaded.fix !== undefined && checks.some((check) => check.result === "failed");
    await appendFile(process.env.GITHUB_OUTPUT, `fixable=${fixable}\n`);
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
