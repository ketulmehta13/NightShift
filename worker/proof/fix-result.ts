// The hand-over from the fix job to the publish job. The fix job runs repository
// code, so the publish job treats this file as untrusted and checks it again.
import type { Evidence } from "./rules.ts";

export type FixResult = {
  step: string;
  fingerprint: string;
  headline: string;
  /** "proposed" asks for a pull request. The publish job makes the decision. */
  outcome: "proposed" | "suggestion" | "not_fixed";
  /** What was tried, in plain words. */
  summary: string;
  explanation: string;
  attempts: number;
  tokens: number;
  testPath: string;
  files: { path: string; content: string }[];
  evidence: Evidence;
};

/** The same problem may need a separate fix on each branch, so the name has both. */
export function fixBranch(base: string, fingerprint: string): string {
  return `nightshift/${base}/fix-${fingerprint.slice(0, 12)}`;
}

const MAX_FILE_LENGTH = 400_000;

/** Throws if the value does not have the exact shape. */
export function parseFixResults(value: unknown): FixResult[] {
  if (!Array.isArray(value) || value.length > 5) throw new Error("Expected a list of at most 5 fixes.");
  return value.map(parseOne);
}

function parseOne(value: unknown): FixResult {
  const item = object(value);
  const outcome = text(item.outcome, 20);
  if (outcome !== "proposed" && outcome !== "suggestion" && outcome !== "not_fixed") throw new Error("Unknown outcome.");
  const fingerprint = text(item.fingerprint, 32);
  if (!/^[0-9a-f]{32}$/.test(fingerprint)) throw new Error("The fingerprint is not valid.");
  if (!Array.isArray(item.files) || item.files.length > 50) throw new Error("The file list is not valid.");
  const evidence = object(item.evidence);
  const flag = (name: keyof Evidence) => evidence[name] === true;
  return {
    step: text(item.step, 120),
    fingerprint,
    headline: text(item.headline, 300),
    outcome,
    summary: text(item.summary, 2000),
    explanation: text(item.explanation, 2000),
    attempts: count(item.attempts, 3),
    tokens: count(item.tokens, 10_000_000),
    testPath: text(item.testPath, 300),
    files: item.files.map((file: unknown) => {
      const { path, content } = object(file);
      return { path: text(path, 300), content: text(content, MAX_FILE_LENGTH) };
    }),
    evidence: {
      testFailedBefore: flag("testFailedBefore"),
      testPassedAfter: flag("testPassedAfter"),
      existingTestsPassBefore: flag("existingTestsPassBefore"),
      existingTestsPassAfter: flag("existingTestsPassAfter"),
      typecheckPasses: flag("typecheckPasses"),
      buildPasses: flag("buildPasses"),
      stepPassesAfter: flag("stepPassesAfter"),
    },
  };
}

function object(value: unknown): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Error("Expected an object.");
  return value as Record<string, unknown>;
}

function text(value: unknown, limit: number): string {
  if (typeof value !== "string" || value.length > limit) throw new Error("Expected a shorter text.");
  return value;
}

function count(value: unknown, limit: number): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0 || value > limit) {
    throw new Error("Expected a whole number.");
  }
  return value;
}
