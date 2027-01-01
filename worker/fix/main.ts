import { execFileSync } from "node:child_process";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { parseArgs } from "node:util";
import { config as loadEnv } from "dotenv";
import { describeProblem } from "@/lib/problems/describe-problem";
import { incomingReportSchema } from "@/lib/schemas/incoming-report";
import { loadConfig } from "../check/load-config";
import { fixBranch, type FixResult } from "../proof/fix-result";
import { repair, type Problem } from "./agent";
import { MAX_PROBLEMS } from "./limits";
import { ChatCompletionsClient } from "./llm";
import { CommandWorkspace, copyRepository } from "./workspace";

const { values: options } = parseArgs({
  options: {
    config: { type: "string", default: "nightshift.config.ts" },
    report: { type: "string", default: "nightshift-output/report.json" },
    out: { type: "string", default: "nightshift-output" },
    /** For local use: the repository and commit to repair. */
    repo: { type: "string", default: process.cwd() },
    ref: { type: "string", default: "HEAD" },
  },
});

async function main() {
  loadEnv({ path: [".env.local"], quiet: true });
  const config = await loadConfig(options.config);
  if (!config.fix) throw new Error("Fixing is not turned on in this config.");
  const report = incomingReportSchema.parse(JSON.parse(await readFile(options.report, "utf8")));

  const order = { high: 0, medium: 1, low: 2 };
  const problems = new Map<string, Problem & { rank: number }>();
  for (const check of report.checks.filter((item) => item.result === "failed")) {
    const { fingerprint, headline, privateText, severity } = describeProblem(check);
    if (!problems.has(fingerprint)) {
      problems.set(fingerprint, { step: check.step, fingerprint, headline, details: privateText, rank: order[severity] });
    }
  }
  const base = process.env.GITHUB_REF_NAME ?? options.ref;
  const waiting = [...problems.values()].filter(({ fingerprint, headline }) => {
    const branch = fixBranch(base, fingerprint);
    if (!branchExists(branch)) return true;
    console.log(`- ${headline}: skipped, because an earlier fix is waiting on ${branch}.`);
    return false;
  });
  waiting.sort((a, b) => a.rank - b.rank);

  const llm = ChatCompletionsClient.fromEnvironment(process.env);
  const { SANDBOX_USER: user, SANDBOX_REPO, SANDBOX_TOOLS } = process.env;
  if (process.env.GITHUB_ACTIONS && !(user && SANDBOX_REPO && SANDBOX_TOOLS)) {
    throw new Error("On GitHub, repository code must run as a separate user.");
  }
  const copy = SANDBOX_REPO ? null : await copyRepository(options.repo, options.ref);
  const results: FixResult[] = [];
  try {
    const workspace = new CommandWorkspace({
      repo: SANDBOX_REPO ?? copy!.repo,
      tools: SANDBOX_TOOLS ?? process.cwd(),
      configFile: options.config,
      start: { command: config.fix.start, directory: config.fix.directory, url: config.fix.url },
      user,
    });
    for (const problem of waiting.slice(0, MAX_PROBLEMS)) {
      await workspace.reset();
      const result = await repair(problem, { llm, workspace, config: config.fix });
      results.push(result);
      const line = `- ${result.headline}: ${result.summary} (${result.tokens} tokens)`;
      console.log(line);
      if (process.env.GITHUB_STEP_SUMMARY) await appendFile(process.env.GITHUB_STEP_SUMMARY, `${line}\n`);
    }
  } finally {
    await copy?.remove();
  }
  await mkdir(options.out, { recursive: true });
  await writeFile(`${options.out}/fixes.json`, JSON.stringify(results));
}

/** A fix that waits for review must not be made again every night. */
function branchExists(branch: string): boolean {
  try {
    return execFileSync("git", ["ls-remote", "origin", `refs/heads/${branch}`], { cwd: options.repo, stdio: "pipe", timeout: 20_000 }).length > 0;
  } catch {
    return false;
  }
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
