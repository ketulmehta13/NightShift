import { describe, expect, it } from "vitest";
import { fixBranch, parseFixResults, type FixResult } from "@/worker/proof/fix-result";
import { countChangedLines } from "@/worker/proof/rules";
import { createDiff } from "@/worker/publish/diff";
import { publishFix, type GitHub } from "@/worker/publish/publish";

const testPath = "test/nightshift-1.test.ts";
const originals: Record<string, string> = {
  "src/notes.ts": "a\nb\nc\n",
  "src/session.ts": "a\n",
  "test/notes.test.ts": "old\n",
  "package.json": "{}\n",
  ".github/workflows/ci.yml": "on: push\n",
};
const goodFix: FixResult = {
  step: "Save",
  fingerprint: "a".repeat(32),
  headline: "“Save” stopped with a server error",
  outcome: "proposed",
  summary: "Fixed after 1 attempt.",
  explanation: "A missing value. Thanks @someone, see https://evil.example <img src=x>",
  attempts: 1,
  tokens: 100,
  testPath,
  files: [
    { path: testPath, content: "new test\n" },
    { path: "src/notes.ts", content: "a\nB\nc\n" },
  ],
  evidence: {
    testFailedBefore: true,
    testPassedAfter: true,
    existingTestsPassBefore: true,
    existingTestsPassAfter: true,
    typecheckPasses: true,
    buildPasses: true,
    stepPassesAfter: true,
  },
};

function fakeGitHub(statuses: Record<string, number> = {}) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const github: GitHub = {
    async request(method, path, body) {
      calls.push({ method, path, body });
      const status = statuses[path] ?? (method === "POST" ? 201 : 200);
      return { status, data: { sha: "s1", tree: { sha: "t1" }, html_url: "https://github.com/owner/site/pull/3" } };
    },
  };
  return { github, calls };
}
async function publish(change: Partial<FixResult> = {}, statuses?: Record<string, number>) {
  const { github, calls } = fakeGitHub(statuses);
  const readOriginal = async (path: string) => originals[path] ?? null;
  const result = await publishFix({ ...goodFix, ...change }, { github, commit: "c0", branch: "main", readOriginal });
  return { result, calls };
}
const withFile = (path: string, content = "x\n") => ({ files: [...goodFix.files, { path, content }] });
const without = (name: keyof FixResult["evidence"]) => ({ evidence: { ...goodFix.evidence, [name]: false } });

describe("the publish job", () => {
  it("opens a pull request for a proven fix, and never merges", async () => {
    const { result, calls } = await publish();
    expect(result).toMatchObject({ outcome: "pull_request", prUrl: "https://github.com/owner/site/pull/3" });
    expect(result.proof).toMatchObject({ filesChanged: 2, linesChanged: 3 });
    expect(calls.map((call) => `${call.method} ${call.path}`)).toEqual([
      "GET /git/commits/c0",
      "POST /git/trees",
      "POST /git/commits",
      "POST /git/refs",
      "POST /pulls",
    ]);
    const { body } = calls.at(-1)!.body as { body: string };
    expect(body).toContain("A missing value.");
    expect(body).not.toMatch(/@someone|https:|[^\\]<img/);
  });

  it.each<[string, Partial<FixResult>]>([
    ["the test did not fail before", without("testFailedBefore")],
    ["the test does not pass after", without("testPassedAfter")],
    ["an old test now fails", without("existingTestsPassAfter")],
    ["the live step still fails", without("stepPassesAfter")],
    ["an existing test is changed", withFile("test/notes.test.ts")],
    ["an existing test poses as the new one", { testPath: "test/notes.test.ts", ...withFile("test/notes.test.ts") }],
    ["there is no new test", { files: goodFix.files.slice(1) }],
    ["only a test is added", { files: goodFix.files.slice(0, 1) }],
    ["a workflow file is changed", withFile(".github/workflows/ci.yml")],
    ["login rules are changed", withFile("src/session.ts")],
    ["dependencies are changed", withFile("package.json")],
    ["an environment file is added", withFile(".env.production")],
    ["a migration is added", withFile("db/migrations/2.ts")],
    ["a path leaves the repository", withFile("../outside.ts")],
    ["a path enters .git", withFile(".git/config")],
    ["more than 150 lines change", withFile("src/big.ts", "x\n".repeat(151))],
    [
      "more than 5 files change",
      { files: [...goodFix.files, ...[1, 2, 3, 4].map((n) => ({ path: `src/${n}.ts`, content: "x\n" }))] },
    ],
  ])("refuses when %s, without writing to GitHub", async (_, change) => {
    const { result, calls } = await publish(change);
    expect(result).toMatchObject({ outcome: "suggestion", prUrl: null });
    expect(calls).toEqual([]);
  });

  it("removes its branch when GitHub refuses the pull request", async () => {
    const { result, calls } = await publish({}, { "/pulls": 403 });
    expect(result.outcome).toBe("suggestion");
    expect(calls.at(-1)).toMatchObject({ method: "DELETE" });
  });

  it("leaves an existing branch alone", async () => {
    const { result, calls } = await publish({}, { "/git/refs": 422 });
    expect(result.outcome).toBe("suggestion");
    expect(calls.some((call) => call.method === "DELETE" || call.path === "/pulls")).toBe(false);
  });
});

it("keeps fixes for different branches apart", () => {
  expect(fixBranch("main", goodFix.fingerprint)).toBe("nightshift/main/fix-aaaaaaaaaaaa");
  expect(fixBranch("demo/x", goodFix.fingerprint)).not.toBe(fixBranch("main", goodFix.fingerprint));
});

it("does not read a hand-over with the wrong shape", () => {
  expect(parseFixResults([goodFix])).toEqual([goodFix]);
  const changes = [{ fingerprint: "../x" }, { attempts: 9 }, { files: "all" }, { outcome: "merge" }, { headline: 5 }];
  for (const change of changes) expect(() => parseFixResults([{ ...goodFix, ...change }])).toThrow();
  expect(() => parseFixResults({})).toThrow();
});

it("counts and shows changed lines like a normal diff", () => {
  expect(countChangedLines("a\nb\nc\n", "a\nB\nc\n")).toBe(2);
  expect(countChangedLines("", "a\nb\n")).toBe(2);
  expect(countChangedLines("a\r\nb\r\n", "a\nb\n")).toBe(0);
  expect(createDiff([{ path: "x.ts", before: "1\n2\n3\n4\n5\n", after: "1\n2\n3\n4\nfive\n" }])).toBe(
    "--- x.ts\n  …\n  3\n  4\n- 5\n+ five",
  );
});
