// The proof rules. Plain code with no packages, because the publish job runs
// this file directly with Node and installs nothing.

export const MAX_FILES = 5;
export const MAX_LINES = 150;

export type Evidence = {
  /** The new test failed on the unchanged code, at its own assertion. */
  testFailedBefore: boolean;
  testPassedAfter: boolean;
  /** Every existing test passed before the change, and still does. */
  existingTestsPassBefore: boolean;
  existingTestsPassAfter: boolean;
  typecheckPasses: boolean;
  buildPasses: boolean;
  /** The step that failed on the live site passes on a local copy with the fix. */
  stepPassesAfter: boolean;
};

export type FileChange = { path: string; before: string | null; after: string };

const protectedPaths: [RegExp, string][] = [
  [/^\.github\//i, "a workflow file"],
  [/(^|\/)\.env|(^|\/)\.npmrc$/i, "an environment file"],
  [/(^|\/)[^/]*(auth|login|log-in|signin|sign-in|session|password|permission)[^/]*(\/|$)|(^|\/)(middleware|proxy)\.[a-z]+$/i, "login rules"],
  [/(^|\/)(migrations?|drizzle|prisma)\/|\.sql$/i, "a database migration"],
  [
    /(^|\/)(package(-lock)?\.json|npm-shrinkwrap\.json|yarn\.lock|pnpm-lock\.yaml|pnpm-workspace\.yaml|bun\.lockb?|requirements[^/]*\.txt|pyproject\.toml)$/i,
    "dependencies",
  ],
  [/(^|\/)(nightshift[^/]*\.config\.[a-z]+$|worker\/)/i, "NightShift's own rules"],
  [/(^|\/)(tsconfig[^/]*\.json|(vitest|jest|playwright|eslint|vite|next)\.config\.[a-z]+)$/i, "test or build settings"],
];

const testPath = /(^|\/)(tests?|__tests__|e2e|spec)\/|\.(test|spec)\.[a-z]+$/i;

/** Returns every broken rule in plain words. An empty list means a pull request is allowed. */
export function findBrokenRules(changes: FileChange[], newTestPath: string, evidence: Evidence): string[] {
  const broken: string[] = [];
  const need = (ok: unknown, message: string) => {
    if (ok !== true) broken.push(message);
  };

  need(evidence.testFailedBefore, "The new test did not fail for the expected reason before the fix.");
  need(evidence.testPassedAfter, "The new test does not pass after the fix.");
  need(evidence.existingTestsPassBefore, "The existing tests did not pass before the fix, so nothing can be proven.");
  need(evidence.existingTestsPassAfter, "A test that passed before no longer passes.");
  need(evidence.typecheckPasses, "The type check fails.");
  need(evidence.buildPasses, "The build fails.");
  need(evidence.stepPassesAfter, "The step that broke on the live site still fails.");

  const newTest = changes.find((change) => change.path === newTestPath);
  need(newTest !== undefined && newTest.before === null, "The change has no new test.");
  need(changes.some((change) => change.path !== newTestPath), "The change does not touch any code.");
  need(new Set(changes.map((change) => change.path.toLowerCase())).size === changes.length, "A file is listed twice.");

  for (const { path, before } of changes) {
    need(isSafePath(path), `The path ${JSON.stringify(path)} is not allowed.`);
    if (path !== newTestPath && testPath.test(path)) {
      broken.push(before === null ? `It adds an extra test file: ${path}.` : `It changes an existing test: ${path}.`);
    }
    for (const [pattern, name] of protectedPaths) {
      if (pattern.test(path)) broken.push(`It touches ${name}: ${path}.`);
    }
  }

  need(changes.length <= MAX_FILES, `It changes ${changes.length} files. The limit is ${MAX_FILES}.`);
  const lines = countAllLines(changes);
  need(lines <= MAX_LINES, `It changes ${lines} lines. The limit is ${MAX_LINES}.`);
  return broken;
}

export function isSafePath(path: string): boolean {
  return (
    /^[\w@()[\]. /-]+$/.test(path) &&
    !path.startsWith("/") &&
    path.split("/").every((part) => part !== "" && part !== "." && part !== ".." && part.toLowerCase() !== ".git")
  );
}

export function countAllLines(changes: FileChange[]): number {
  return changes.reduce((sum, change) => sum + countChangedLines(change.before ?? "", change.after), 0);
}

/** Added plus removed lines, as in a normal diff. */
export function countChangedLines(before: string, after: string): number {
  const split = (text: string) => (text === "" ? [] : text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n"));
  let a = split(before);
  let b = split(after);
  while (a.length && b.length && a[0] === b[0]) [a, b] = [a.slice(1), b.slice(1)];
  while (a.length && b.length && a.at(-1) === b.at(-1)) [a, b] = [a.slice(0, -1), b.slice(0, -1)];
  // The longest common part, one row at a time.
  let row = new Array<number>(b.length + 1).fill(0);
  for (const line of a) {
    const next = [0];
    for (let i = 0; i < b.length; i++) {
      next.push(line === b[i] ? row[i]! + 1 : Math.max(row[i + 1]!, next[i]!));
    }
    row = next;
  }
  return a.length + b.length - 2 * row[b.length]!;
}
