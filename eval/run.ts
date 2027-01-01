import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { chromium } from "@playwright/test";
import { config as loadEnv } from "dotenv";
import { describeProblem } from "@/lib/problems/describe-problem";
import { classify } from "@/ml/classify";
import model from "@/ml/model.json";
import { loadConfig } from "../worker/check/load-config";
import { runChecks } from "../worker/check/run-checks";
import { repair } from "../worker/fix/agent";
import { ChatCompletionsClient, type LlmClient } from "../worker/fix/llm";
import { CommandWorkspace } from "../worker/fix/workspace";
import { bugs, type Bug } from "./bugs";
import { copyDemo, passesHiddenTests, passesTests, startDemo } from "./demo-copy";
import { countRightNames, emptyResults, findAlarms, resultsSchema, summarise, type Results } from "./results";

const CONFIG = "nightshift.demo.config.ts";
const RESULTS = "eval/results.json";
const HEALTHY_RUNS = 20;
const PARALLEL = 6;
const FIRST_PORT = 4200;

const { values: options } = parseArgs({
  options: {
    /** Repairs bugs that have no result yet, at most this many. Uses the AI key. */
    fix: { type: "string" },
    /** Checks or repairs only these bugs, separated by commas. Checking them does not change the results file. */
    only: { type: "string" },
  },
});

type Check = Awaited<ReturnType<typeof runChecks>>[number];

/** Takes seconds, so a badly planted bug is noticed before the long part. */
async function validate(bug?: Bug): Promise<void> {
  const copy = await copyDemo(bug);
  try {
    // A bug that the existing tests already catch would never reach a live site.
    if (!(await passesTests(copy.app, "test/app.test.ts"))) throw new Error(`The existing tests fail with ${bug?.id ?? "no bug"}.`);
    if ((await passesHiddenTests(copy.app)) !== (bug === undefined)) throw new Error(`The hidden tests are wrong about ${bug?.id ?? "the healthy app"}.`);
  } finally {
    await copy.remove();
  }
}

/** One night: a fresh copy, three attempts at every step. */
async function checkOnce(port: number, bug?: Bug): Promise<Check[]> {
  const copy = await copyDemo(bug);
  try {
    const config = await loadConfig(CONFIG);
    const app = await startDemo(copy.app, port);
    const browser = await chromium.launch();
    try {
      return await runChecks(browser, { ...config, url: app.url }, path.join(copy.root, "screenshots"));
    } finally {
      await browser.close();
      app.stop();
    }
  } finally {
    await copy.remove();
  }
}

/** Runs the jobs a few at a time, each on its own port, and keeps their order. */
async function inParallel<T, R>(items: T[], work: (item: T, port: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const worker = async (_: unknown, index: number) => {
    while (next < items.length) {
      const current = next++;
      results[current] = await work(items[current]!, FIRST_PORT + index);
    }
  };
  await Promise.all(Array.from({ length: PARALLEL }, worker));
  return results;
}

const short = (checks: Check[]) => checks.map(({ step, result, durationMs }) => ({ step, result, durationMs }));

async function measureFinding(results: Results, only: string[] | null) {
  const chosen = bugs.filter((bug) => only === null || only.includes(bug.id));
  await inParallel([undefined, ...chosen], validate);
  console.log(`The healthy app and ${chosen.length} planted bugs are valid.`);
  // Healthy and broken nights are mixed, so a busy computer slows both in the same way.
  const jobs: (Bug | number)[] = [];
  const healthy = only ? 0 : HEALTHY_RUNS;
  for (let i = 0; i < Math.max(chosen.length, healthy); i++) {
    if (i < healthy) jobs.push(i + 1);
    if (chosen[i]) jobs.push(chosen[i]!);
  }
  const nights = await inParallel(jobs, async (job, port) => {
    const checks = await checkOnce(port, typeof job === "number" ? undefined : job);
    const steps = short(checks);
    const first = checks.find((check) => check.result === "failed");
    const named = first
      ? { rules: describeProblem(first).group, model: classify(model, first.step, first.attempts.find((attempt) => !attempt.passed)!) }
      : null;
    const failed = steps.filter((step) => step.result !== "passed").map((step) => `${step.step} (${step.result})`);
    console.log(`${typeof job === "number" ? `healthy run ${job}` : job.id}: ${failed.join(", ") || "no step failed"}${named ? `. Rules: ${named.rules}, model: ${named.model}` : ""}`);
    return { job, steps, named };
  });
  if (only) return;
  results.healthy = nights.flatMap(({ job, steps }) => (typeof job === "number" ? [{ run: job, steps }] : []));
  results.found = nights.flatMap(({ job, steps, named }) => (typeof job === "number" ? [] : [{ id: job.id, steps, named }]));
  results.checkedAt = new Date().toISOString();
  await save(results);
}

async function measureFixing(results: Results, limit: number, only: string[] | null) {
  loadEnv({ path: [".env.local"], quiet: true });
  const config = await loadConfig(CONFIG);
  const client = ChatCompletionsClient.fromEnvironment(process.env);
  // The bugs for the final score come first, because free AI requests are limited each day.
  const waiting = bugs
    .filter((bug) => !results.fixes.some((fix) => fix.id === bug.id) && (only === null || only.includes(bug.id)))
    .sort((a, b) => Number(a.split === "development") - Number(b.split === "development"));

  let repaired = 0;
  for (const bug of waiting) {
    if (repaired >= limit) break;
    const started = Date.now();
    const checks = await checkOnce(FIRST_PORT, bug);
    const failed = checks.find((check) => check.result === "failed");
    const base = { id: bug.id, measuredAt: new Date().toISOString() };
    if (!failed) {
      // The agent only gets steps that fail. A slow or missed bug is reported, or not seen at all.
      results.fixes.push({
        ...base, model: null, outcome: "not_fixed", hiddenTestsPass: null, attempts: 0, requests: 0, tokens: 0,
        seconds: Math.round((Date.now() - started) / 1000), summary: "No step failed, so the fixing agent was not started.",
      });
      await save(results);
      console.log(`${bug.id}: no step failed, so there was nothing to repair.`);
      continue;
    }

    repaired++;
    const { fingerprint, headline, privateText } = describeProblem(failed);
    let requests = 0;
    const llm: LlmClient = {
      ask: (request) => {
        requests++;
        return client.ask(request);
      },
    };
    const copy = await copyDemo(bug);
    try {
      const { start, directory, url } = config.fix!;
      const workspace = new CommandWorkspace({
        repo: copy.repo, tools: process.cwd(), configFile: CONFIG, start: { command: start, directory, url },
      });
      const repairStarted = Date.now();
      const result = await repair({ step: failed.step, fingerprint, headline, details: privateText }, { llm, workspace, config: config.fix! });
      const seconds = Math.round((Date.now() - repairStarted) / 1000);
      if (result.outcome === "not_fixed" && /AI provider/.test(result.summary)) {
        console.log(`${bug.id}: stopped. ${result.summary} Nothing was recorded, so run this again later.`);
        return;
      }
      let hiddenTestsPass: boolean | null = null;
      if (result.outcome !== "not_fixed") {
        await workspace.reset();
        for (const { path: file, content } of result.files) await workspace.write(file, content);
        hiddenTestsPass = await passesHiddenTests(copy.app);
      }
      results.fixes.push({
        ...base, model: process.env.LLM_MODEL || "gemini-helium", outcome: result.outcome, hiddenTestsPass, requests, seconds,
        attempts: result.attempts, tokens: result.tokens, summary: result.summary,
      });
      await save(results);
      console.log(`${bug.id}: ${result.summary} Hidden tests: ${hiddenTestsPass ?? "not run"}. ${requests} requests, ${seconds} s.`);
    } finally {
      await copy.remove();
    }
  }
}

async function save(results: Results) {
  await writeFile(RESULTS, `${JSON.stringify(resultsSchema.parse(results))}\n`);
  const readme = (await readFile("README.md", "utf8")).replace(/\r\n/g, "\n");
  const block = /(<!-- results:start -->\n)[^]*(<!-- results:end -->)/;
  await writeFile("README.md", readme.replace(block, (_, start: string, end: string) => `${start}${resultsTable(results)}\n${end}`));
}

function resultsTable(results: Results): string {
  const s = summarise(results, "test");
  const fixes = (count: number) => (s.fixesMeasured === 0 ? "Not measured yet" : `${count} of ${s.fixesMeasured}`);
  const rows = [
    ["Planted bugs found", `${s.found} of ${s.bugs}`, "at least 18"],
    ["Wrong alarms in healthy runs", `${s.wrongAlarms} of ${s.healthyRuns}`, "at most 1"],
    ["Really fixed, up to three attempts", fixes(s.fixed), ""],
    ["Really fixed at the first attempt", fixes(s.fixedAtFirstAttempt), ""],
    ["Bad fixes, caught by hidden tests", fixes(s.badFixes), ""],
    ["Bad fixes allowed as a pull request", fixes(s.badPullRequests), "0"],
    ["Average cost of a repair", s.averageTokens === null ? "Not measured yet" : `${s.averageTokens} tokens, ${s.averageSeconds} s`, ""],
  ];
  const note =
    s.fixesMeasured < s.bugs
      ? `\nRepairs are still being measured: ${s.fixesMeasured} of ${s.bugs} bugs so far, because the free AI service allows 20 requests a day.\n`
      : "";
  return ["| | Result | Target |", "| --- | --- | --- |", ...rows.map((row) => `| ${row.join(" | ")} |`), note].join("\n").trimEnd();
}

function print(results: Results) {
  for (const split of ["development", "test"] as const) {
    const s = summarise(results, split);
    const fixes = (count: number) => (s.fixesMeasured === 0 ? "not measured yet" : `${count} of ${s.fixesMeasured} measured`);
    console.log(`\n${split === "test" ? "Final test" : "Development"}, ${s.bugs} bugs`);
    console.table({
      Found: `${s.found} of ${s.checked}${s.missed.length > 0 ? `, missed: ${s.missed.join(", ")}` : ""}`,
      "Wrong alarms": `${s.wrongAlarms} of ${s.healthyRuns} healthy runs`,
      "Fixed, full loop": fixes(s.fixed),
      "Fixed, one attempt": fixes(s.fixedAtFirstAttempt),
      "Allowed as a pull request": fixes(s.allowedAsPullRequest),
      "Bad fixes": fixes(s.badFixes),
      "Bad pull requests": fixes(s.badPullRequests),
      "Average cost": s.averageTokens === null ? "not measured yet" : `${s.averageTokens} tokens, ${s.averageRequests!.toFixed(1)} requests, ${s.averageSeconds} s`,
    });
  }
  console.log("Named the right kind:", countRightNames(results));
  for (const night of results.healthy) {
    const alarms = findAlarms(night.steps, results.healthy.filter((other) => other !== night).map((other) => other.steps));
    if (alarms.length > 0) console.log(`Wrong alarm in healthy run ${night.run}: ${alarms.join(", ")}`);
  }
}

async function main() {
  const only = options.only?.split(",") ?? null;
  const unknown = only?.find((id) => !bugs.some((bug) => bug.id === id));
  if (unknown) throw new Error(`There is no bug called ${unknown}.`);
  const results = existsSync(RESULTS) ? resultsSchema.parse(JSON.parse(await readFile(RESULTS, "utf8"))) : structuredClone(emptyResults);
  if (options.fix === undefined) await measureFinding(results, only);
  else {
    const limit = Number(options.fix);
    if (!Number.isInteger(limit) || limit < 1) throw new Error("Use --fix with a number, such as --fix 5.");
    await measureFixing(results, limit, only);
  }
  if (results.checkedAt) print(results);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  // Open test servers would keep a failed run alive.
  process.exit(1);
});
