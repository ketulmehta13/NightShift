// Runs with Node directly and installs no packages. It never runs repository code.
import { fixBranch, type FixResult } from "../proof/fix-result.ts";
import { createDiff } from "./diff.ts";
import { countAllLines, findBrokenRules, isSafePath, type FileChange } from "../proof/rules.ts";

export interface GitHub {
  request(method: string, path: string, body?: unknown): Promise<{ status: number; data: unknown }>;
}

export type PublishedFix = {
  step: string;
  attempts: number;
  outcome: "pull_request" | "suggestion" | "not_fixed";
  prUrl: string | null;
  proof: {
    testFailedBefore: boolean;
    testPassedAfter: boolean;
    existingTestsPass: boolean;
    filesChanged: number;
    linesChanged: number;
  } | null;
  summary: string;
  /** The change, for the owner only. */
  diff: string | null;
  tokens: number;
};

type Context = {
  github: GitHub;
  /** The commit that was repaired, and its branch. */
  commit: string;
  branch: string;
  /** Returns the file at that commit, null if it does not exist, and throws for a link. */
  readOriginal: (path: string) => Promise<string | null>;
};

/** Applies the proof rules again, then opens a pull request only if all of them hold. */
export async function publishFix(fix: FixResult, context: Context): Promise<PublishedFix> {
  const base = { step: fix.step, attempts: fix.attempts, tokens: fix.tokens, prUrl: null };
  if (fix.outcome === "not_fixed") return { ...base, outcome: "not_fixed", proof: null, diff: null, summary: fix.summary };

  const changes: FileChange[] = [];
  const unsafe: string[] = [];
  for (const { path, content } of fix.files) {
    if (!isSafePath(path)) {
      unsafe.push(`The path ${JSON.stringify(path)} is not allowed.`);
      continue;
    }
    try {
      changes.push({ path, before: await context.readOriginal(path), after: content });
    } catch {
      unsafe.push(`${path} is not a normal file.`);
    }
  }
  const proof = {
    testFailedBefore: fix.evidence.testFailedBefore,
    testPassedAfter: fix.evidence.testPassedAfter,
    existingTestsPass: fix.evidence.existingTestsPassAfter,
    filesChanged: changes.length,
    linesChanged: countAllLines(changes),
  };
  const diff = createDiff(changes);
  const refuse = (reasons: string[]): PublishedFix => ({
    ...base,
    outcome: "suggestion",
    proof,
    diff,
    summary: `A fix was found, but no pull request was opened. ${reasons.join(" ")}`.slice(0, 2000),
  });

  const broken = [...unsafe, ...findBrokenRules(changes, fix.testPath, fix.evidence)];
  if (broken.length > 0) return refuse(broken);

  const prUrl = await openPullRequest(fix, changes, proof, context);
  return prUrl
    ? { ...base, outcome: "pull_request", prUrl, proof, diff, summary: fix.summary }
    : refuse([
        "GitHub did not allow it. Either an earlier fix is still waiting, or Actions may not create pull requests in the repository settings.",
      ]);
}

async function openPullRequest(
  fix: FixResult,
  changes: FileChange[],
  proof: NonNullable<PublishedFix["proof"]>,
  { github, commit, branch }: Context,
): Promise<string | null> {
  const ask = async (method: string, path: string, body?: unknown) => {
    const { status, data } = await github.request(method, path, body);
    if (status >= 300) throw new Error(`GitHub answered ${method} ${path} with status ${status}.`);
    return data as Record<string, unknown>;
  };
  const title = `Fix: ${plain(fix.headline)}`.slice(0, 200);
  const original = await ask("GET", `/git/commits/${commit}`);
  const tree = await ask("POST", "/git/trees", {
    base_tree: (original.tree as { sha: string }).sha,
    tree: changes.map(({ path, after }) => ({ path, mode: "100644", type: "blob", content: after })),
  });
  const created = await ask("POST", "/git/commits", { message: title, tree: tree.sha, parents: [commit] });
  const head = fixBranch(branch, fix.fingerprint);
  const pushed = await github.request("POST", "/git/refs", { ref: `refs/heads/${head}`, sha: created.sha });
  // The branch exists when an earlier fix still waits for review. It is never overwritten.
  if (pushed.status !== 201) return null;

  const { status, data } = await github.request("POST", "/pulls", {
    title,
    head,
    base: branch,
    body: describe(fix, proof),
  });
  const url = (data as { html_url?: unknown } | null)?.html_url;
  if (status === 201 && typeof url === "string") return url;
  // Without its pull request, the branch would block tomorrow's attempt.
  await github.request("DELETE", `/git/refs/heads/${head}`);
  return null;
}

function describe(fix: FixResult, proof: NonNullable<PublishedFix["proof"]>): string {
  return [
    `NightShift found this problem during the “${plain(fix.step)}” step.`,
    "## What was wrong",
    plain(fix.explanation),
    "## Proof",
    `- The new test \`${fix.testPath}\` failed before this change and passes after it.`,
    "- All existing tests and the type check pass. So does the build, if the project has one.",
    "- The step that failed now passes on a local copy.",
    `- ${proof.filesChanged} files and ${proof.linesChanged} lines changed, after ${fix.attempts} ${fix.attempts === 1 ? "attempt" : "attempts"}.`,
    "Please review the change before merging. The next night check will confirm whether it works on the live site.",
  ].join("\n\n").replace(/\n\n- /g, "\n- ").replace("## Proof\n- ", "## Proof\n\n- ");
}

/** The text comes from a model that read untrusted files, so it may not add links, mentions or HTML. */
function plain(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/https?:\/\/\S+/gi, "[link removed]")
    .replace(/[<>[\]!|]/g, (character) => `\\${character}`)
    .replace(/([@#])(?=\w)/g, "$1\u200b")
    .trim();
}
