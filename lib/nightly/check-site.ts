import { sanitize } from "@/lib/reports/sanitize";
import type { QuickCheckResult } from "@/lib/quick-check/result";
import { runQuickCheck } from "@/lib/quick-check/run-quick-check";
import { RefusedError, type Network } from "@/lib/quick-check/safe-fetch";
import type { CheckAttempt, IncomingReport } from "@/lib/schemas/incoming-report";

const ATTEMPTS = 3;
type Attempt = { result: QuickCheckResult } | { error: string };

/** Level 2: the quick check, three times, as a normal nightly report. It only reads pages. */
export async function checkSite(url: string, network?: Network): Promise<IncomingReport> {
  const startedAt = new Date().toISOString();
  const attempts: Attempt[] = [];
  for (let i = 0; i < ATTEMPTS; i++) {
    try {
      attempts.push({ result: await runQuickCheck(new URL(url), network) });
    } catch (error) {
      if (!(error instanceof RefusedError)) throw error;
      attempts.push({ error: error.message });
    }
  }

  const open = attempts.map((attempt): CheckAttempt => {
    if ("error" in attempt) return makeAttempt({ error: attempt.error });
    const { status, responseMs, address } = attempt.result;
    return makeAttempt({ status, durationMs: responseMs, broken: status >= 400 ? { url: address, status } : undefined });
  });
  const checks = [summarise("Open the page", open)];
  // Links say nothing while the page itself is down.
  if (checks[0]!.result === "passed") {
    const links = attempts.flatMap((attempt): CheckAttempt[] => {
      if (!("result" in attempt)) return [];
      const { address, status, responseMs, links } = attempt.result;
      const first = links.broken[0];
      const broken = first && { url: new URL(first.path, address).href, status: first.status };
      return [makeAttempt({ status: broken?.status ?? status, durationMs: responseMs, broken })];
    });
    checks.push({ ...summarise("Follow the links on the page", links), durationMs: 0 });
  }
  return sanitize({ version: 1 as const, status: "completed" as const, startedAt, finishedAt: new Date().toISOString(), checks });
}

type Parts = { status?: number; durationMs?: number; error?: string; broken?: { url: string; status: number } };

function makeAttempt({ status, durationMs = 0, error, broken }: Parts): CheckAttempt {
  const text = error ?? (broken ? `The page returned status ${broken.status}.` : null);
  return {
    passed: text === null,
    durationMs,
    status: status ?? null,
    error: text,
    consoleErrors: [],
    failedRequests: broken ? [{ method: "GET", url: broken.url, reason: `status ${broken.status}` }] : [],
  };
}

function summarise(step: string, attempts: CheckAttempt[]): IncomingReport["checks"][number] {
  const failures = attempts.filter((attempt) => !attempt.passed).length;
  const timed = attempts.filter((attempt) => attempt.passed === failures < 2);
  const times = timed.map((attempt) => attempt.durationMs).sort((a, b) => a - b);
  return {
    step,
    result: failures === 0 ? "passed" : failures >= 2 ? "failed" : "unstable",
    durationMs: times[Math.floor(times.length / 2)] ?? 0,
    attempts,
  };
}
