import { END, START, StateGraph, StateSchema } from "@langchain/langgraph";
import { z } from "zod";
import { sanitizeText } from "@/lib/reports/sanitize";
import type { FixConfig } from "../check/config";
import type { FixResult } from "../proof/fix-result";
import { findBrokenRules, isSafePath, type Evidence, type FileChange } from "../proof/rules";
import { MAX_ATTEMPTS, MAX_MINUTES, MAX_TOKENS, StopError } from "./limits";
import type { LlmClient, LlmRequest } from "./llm";
import {
  choosePrompt, data, filesSchema, patchPrompt, patchSchema, SYSTEM_PROMPT, TEST_MARKER, testPrompt, testSchema, type Patch,
} from "./prompts";
import type { Workspace } from "./workspace";

export type Problem = { step: string; fingerprint: string; headline: string; details: string };
type Dependencies = { llm: LlmClient; workspace: Workspace; config: FixConfig; now?: () => number };

const MAX_TEST_TRIES = 2;
const MAX_FILE_SIZE = 40_000;
/** A project this small is sent whole, which saves one AI request. */
const SMALL_PROJECT = 30_000;
const readable = /\.(m?[jt]sx?|c[jt]s|css|html|vue|svelte|py|rb|php|go)$/i;
const isTest = (path: string) => /(^|\/)(tests?|__tests__)\/|\.(test|spec)\./i.test(path);

const noEvidence: Evidence = {
  testFailedBefore: false,
  testPassedAfter: false,
  existingTestsPassBefore: false,
  existingTestsPassAfter: false,
  typecheckPasses: false,
  buildPasses: false,
  stepPassesAfter: false,
};

const State = new StateSchema({
  problem: z.custom<Problem>(),
  files: z.record(z.string(), z.string()),
  test: z.string(),
  patch: z.custom<Patch | null>(),
  failures: z.array(z.object({ patch: z.string(), output: z.string() })),
  evidence: z.custom<Evidence>(),
  attempts: z.number(),
  tokens: z.number(),
  passed: z.boolean(),
  /** Set when the agent has to stop early. */
  stopped: z.string(),
  result: z.custom<FixResult | null>(),
});
type AgentState = typeof State.State;
type Update = Partial<AgentState>;

/** Tries to repair one problem. It always returns a result, including for a failure. */
export async function repair(problem: Problem, dependencies: Dependencies): Promise<FixResult> {
  const { llm, workspace, config, now = Date.now } = dependencies;
  const deadline = now() + MAX_MINUTES * 60_000;
  const inRepo = (path: string) => (config.directory === "." ? path : `${config.directory}/${path}`);
  const localTestPath = config.testPath.replace("{id}", problem.fingerprint.slice(0, 8));
  const testPath = inRepo(localTestPath);
  const testCommand = config.testOne.replace("{file}", localTestPath);
  const run = (command: string) => workspace.run(command, config.directory);
  const brief = (text: string) => sanitizeText(text.replace(/\u001b\[[0-9;]*m/g, "")).slice(-6000);

  const checkTime = () => {
    if (now() > deadline) throw new StopError(`The ${MAX_MINUTES} minute limit was reached.`);
  };
  async function ask<T>(state: AgentState, request: Omit<LlmRequest<T>, "system">) {
    checkTime();
    if (state.tokens >= MAX_TOKENS) throw new StopError("The token limit was reached.");
    const reply = await llm.ask({ ...request, system: SYSTEM_PROMPT });
    return { value: reply.value, tokens: state.tokens + reply.tokens };
  }
  /** A node that runs out of time, tokens or AI requests sends the agent to the report. */
  const node = (work: (state: AgentState) => Promise<Update>) => async (state: AgentState): Promise<Update> => {
    try {
      checkTime();
      return await work(state);
    } catch (error) {
      if (error instanceof StopError) return { stopped: error.message };
      throw error;
    }
  };

  const reproduce = node(async (state) => {
    const installed = await run(config.install);
    if (!installed.ok) return { stopped: "The project could not be installed." };
    if (config.build && !(await run(config.build)).ok) return { stopped: "The project does not build, even without a change." };
    if (!(await run(config.test)).ok) return { stopped: "The existing tests already fail, so no fix could be proven." };
    const step = await workspace.runStep(problem.step);
    if (step.ok) return { stopped: "The problem could not be reproduced on a local copy." };
    return {
      evidence: { ...state.evidence, existingTestsPassBefore: true },
      problem: { ...problem, details: `${problem.details}\n\nOn a local copy: ${brief(step.output)}` },
    };
  });

  const locate = node(async (state) => {
    const prefix = config.directory === "." ? "" : `${config.directory}/`;
    const paths = (await workspace.listFiles()).filter((path) => path.startsWith(prefix) && readable.test(path));
    const read = async (chosen: string[]) => {
      const files: Record<string, string> = {};
      for (const path of chosen) {
        const content = await workspace.read(path);
        if (content.length <= MAX_FILE_SIZE) files[path] = content;
      }
      return files;
    };
    if (paths.length <= 20) {
      const files = await read(paths);
      if (Object.values(files).join("").length <= SMALL_PROJECT) return { files };
    }
    const { value, tokens } = await ask(state, {
      name: "files",
      schema: filesSchema,
      prompt: choosePrompt(state.problem.details, paths.slice(0, 2000)),
    });
    const files = await read(value.paths.filter((path) => paths.includes(path)));
    return Object.keys(files).length > 0 ? { files, tokens } : { tokens, stopped: "The cause could not be located." };
  });

  const writeTest = node(async (state) => {
    let { tokens } = state;
    let lastOutput = "";
    for (let attempt = 0; attempt < MAX_TEST_TRIES; attempt++) {
      const reply = await ask({ ...state, tokens }, {
        name: "test",
        schema: testSchema,
        prompt: testPrompt({ problem: state.problem.details, files: state.files, testPath, command: testCommand, lastOutput }),
      });
      tokens = reply.tokens;
      await workspace.reset();
      await workspace.write(testPath, reply.value.content);
      const { ok, output } = await run(testCommand);
      if (!ok && failedAsExpected(output)) {
        return { tokens, test: reply.value.content, evidence: { ...state.evidence, testFailedBefore: true } };
      }
      lastOutput = ok ? "The test passed, but it has to fail before the fix." : brief(output);
    }
    return { tokens, stopped: "No test could be written that fails because of this problem." };
  });

  const proposeFix = node(async (state) => {
    const { value, tokens } = await ask(state, {
      name: "fix",
      schema: patchSchema,
      prompt: patchPrompt({
        problem: state.problem.details,
        files: state.files,
        testPath,
        test: state.test,
        failures: state.failures,
      }),
    });
    return { patch: value, tokens, attempts: state.attempts + 1, passed: false };
  });

  const runTests = node(async (state) => {
    const failed = (output: string): Update => ({
      failures: [...state.failures, { patch: JSON.stringify(state.patch!.edits), output: brief(output) }],
    });
    let changed: Record<string, string>;
    try {
      changed = applyEdits(state.files, state.patch!);
    } catch (error) {
      return failed(error instanceof Error ? error.message : String(error));
    }
    await workspace.reset();
    await workspace.write(testPath, state.test);
    for (const [path, content] of Object.entries(changed)) await workspace.write(path, content);

    const evidence = { ...state.evidence };
    const steps: [keyof Evidence, () => Promise<{ ok: boolean; output: string }>][] = [
      ["testPassedAfter", () => run(testCommand)],
      ["existingTestsPassAfter", () => run(config.test)],
      ["typecheckPasses", () => run(config.typecheck)],
      ["buildPasses", async () => (config.build ? run(config.build) : { ok: true, output: "" })],
      ["stepPassesAfter", () => workspace.runStep(problem.step)],
    ];
    for (const [name, check] of steps) {
      checkTime();
      const { ok, output } = await check();
      if (!ok) return failed(output);
      evidence[name] = true;
    }
    return { passed: true, evidence };
  });

  const report = async (state: AgentState): Promise<Update> => {
    const changes: FileChange[] = [];
    if (state.passed && state.patch) {
      changes.push({ path: testPath, before: null, after: state.test });
      for (const [path, after] of Object.entries(applyEdits(state.files, state.patch))) {
        changes.push({ path, before: state.files[path] ?? null, after });
      }
    }
    const broken = state.passed ? findBrokenRules(changes, testPath, state.evidence) : [];
    const outcome = !state.passed ? "not_fixed" : broken.length > 0 ? "suggestion" : "proposed";
    const tries = `${state.attempts} ${state.attempts === 1 ? "attempt" : "attempts"}`;
    const summary = {
      proposed: `Fixed after ${tries}. Every test passes.`,
      suggestion: `A fix was found after ${tries}, but it may not become a pull request. ${broken.join(" ")}`,
      not_fixed: state.stopped
        ? `No fix after ${tries}. ${state.stopped}`
        : `No fix after ${tries}. Each one failed the tests.`,
    }[outcome];
    return {
      result: {
        step: problem.step,
        fingerprint: problem.fingerprint,
        headline: problem.headline,
        outcome,
        summary: summary.slice(0, 2000),
        explanation: sanitizeText(state.patch && state.passed ? state.patch.explanation : "").slice(0, 2000),
        attempts: state.attempts,
        tokens: state.tokens,
        testPath,
        files: changes.map(({ path, after }) => ({ path, content: after })),
        evidence: state.evidence,
      },
    };
  };

  const unlessStopped = (next: "locate" | "writeTest" | "proposeFix" | "runTests") => (state: AgentState) =>
    state.stopped ? "report" : next;

  const graph = new StateGraph(State)
    .addNode("reproduce", reproduce)
    .addNode("locate", locate)
    .addNode("writeTest", writeTest)
    .addNode("proposeFix", proposeFix)
    .addNode("runTests", runTests)
    .addNode("report", report)
    .addEdge(START, "reproduce")
    .addConditionalEdges("reproduce", unlessStopped("locate"), ["locate", "report"])
    .addConditionalEdges("locate", unlessStopped("writeTest"), ["writeTest", "report"])
    .addConditionalEdges("writeTest", unlessStopped("proposeFix"), ["proposeFix", "report"])
    .addConditionalEdges("proposeFix", unlessStopped("runTests"), ["runTests", "report"])
    .addConditionalEdges(
      "runTests",
      (state) => (state.passed || state.stopped || state.attempts >= MAX_ATTEMPTS ? "report" : "proposeFix"),
      ["proposeFix", "report"],
    )
    .addEdge("report", END)
    .compile();

  const final = await graph.invoke(
    {
      problem,
      files: {},
      test: "",
      patch: null,
      failures: [],
      evidence: noEvidence,
      attempts: 0,
      tokens: 0,
      passed: false,
      stopped: "",
      result: null,
    },
    { recursionLimit: 20 },
  );
  return final.result!;
}

/** The test must fail at its own assertion, not because of a typo or a missing import. */
export function failedAsExpected(output: string): boolean {
  return (
    output.includes(TEST_MARKER) &&
    !/SyntaxError|ERR_MODULE_NOT_FOUND|Cannot find (module|package)|ERR_UNSUPPORTED|ReferenceError/.test(output)
  );
}

export function applyEdits(files: Record<string, string>, patch: Patch): Record<string, string> {
  const changed: Record<string, string> = {};
  for (const { path, find, replace } of patch.edits) {
    const current = changed[path] ?? files[path];
    if (!isSafePath(path) || current === undefined) throw new Error(`${path} is not one of the files shown.`);
    if (isTest(path)) throw new Error(`${path} is a test, which may not be changed.`);
    if (find === "" || current.split(find).length !== 2) {
      throw new Error(`In ${path}, "find" must appear exactly once.\n${data("find", find)}`);
    }
    changed[path] = current.replace(find, () => replace);
  }
  return changed;
}
