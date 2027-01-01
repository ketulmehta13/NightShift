import { mkdir } from "node:fs/promises";
import path from "node:path";
import type { Browser, Page } from "@playwright/test";
import { sanitize } from "@/lib/reports/sanitize";
import type { CheckAttempt, IncomingReport } from "@/lib/schemas/incoming-report";
import type { NightShiftConfig, Step } from "./config";

type Check = IncomingReport["checks"][number];

const STEP_TIMEOUT_MS = 45_000;
const ACTION_TIMEOUT_MS = 15_000;
const MAX_ITEMS = 20;

/** Every step runs three times. Two failures decide, and the median is the time it took. */
export async function checkStep(
  name: string,
  attempt: (number: number) => Promise<CheckAttempt>,
): Promise<Check> {
  const attempts = [await attempt(1), await attempt(2), await attempt(3)];
  const failures = attempts.filter((item) => !item.passed).length;
  // A failed attempt says nothing about speed.
  const timed = failures < 2 ? attempts.filter((item) => item.passed) : attempts;
  const times = timed.map((item) => item.durationMs).sort((a, b) => a - b);
  return {
    step: name,
    result: failures === 0 ? "passed" : failures >= 2 ? "failed" : "unstable",
    durationMs: times[Math.floor(times.length / 2)]!,
    attempts,
  };
}

export async function runChecks(
  browser: Browser,
  config: NightShiftConfig,
  screenshotDir: string,
): Promise<Check[]> {
  await mkdir(screenshotDir, { recursive: true });
  const results: Check[] = [];
  for (const [index, step] of config.steps.entries()) {
    const result = await checkStep(step.name, (number) =>
      attemptStep(browser, config.url, step, path.join(screenshotDir, `step-${index + 1}-attempt-${number}.png`)),
    );
    results.push(sanitize(result));
  }
  return results;
}

export async function attemptStep(
  browser: Browser,
  baseURL: string,
  step: Step,
  screenshotPath: string,
): Promise<CheckAttempt> {
  const context = await browser.newContext({ baseURL });
  const page = await context.newPage();
  page.setDefaultTimeout(ACTION_TIMEOUT_MS);
  page.setDefaultNavigationTimeout(STEP_TIMEOUT_MS);
  const seen = watchPage(page, new URL(baseURL).origin);

  const start = performance.now();
  let error: string | null = null;
  try {
    await withTimeout(step.run(page), STEP_TIMEOUT_MS);
    if (seen.status !== null && seen.status >= 400) error = `The page returned status ${seen.status}.`;
    else if (seen.serverError) error = seen.serverError;
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught);
  }
  const durationMs = Math.round(performance.now() - start);

  // A missing screenshot must not change the result.
  await page.screenshot({ path: screenshotPath }).catch(() => undefined);
  await context.close().catch(() => undefined);

  return {
    passed: error === null,
    durationMs,
    status: seen.status,
    error: error === null ? null : clean(error, 1000),
    consoleErrors: seen.consoleErrors.slice(0, MAX_ITEMS),
    failedRequests: seen.failedRequests.slice(0, MAX_ITEMS),
  };
}

function watchPage(page: Page, origin: string) {
  const seen = {
    status: null as number | null,
    serverError: null as string | null,
    consoleErrors: [] as string[],
    failedRequests: [] as CheckAttempt["failedRequests"],
  };
  page.on("console", (message) => {
    if (message.type() === "error") seen.consoleErrors.push(clean(message.text(), 500));
  });
  page.on("pageerror", (error) => seen.consoleErrors.push(clean(error.message, 500)));
  page.on("requestfailed", (request) => {
    const reason = request.failure()?.errorText ?? "failed";
    // Browsers cancel requests all the time, for example when a page changes.
    if (reason === "net::ERR_ABORTED") return;
    seen.failedRequests.push({ method: request.method(), url: shortUrl(request.url()), reason });
  });
  page.on("response", (response) => {
    const request = response.request();
    const status = response.status();
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) seen.status = status;
    if (status < 400) return;
    const url = shortUrl(response.url());
    seen.failedRequests.push({ method: request.method(), url, reason: `status ${status}` });
    if (status >= 500 && new URL(response.url()).origin === origin) {
      seen.serverError ??= `${request.method()} ${url} returned status ${status}.`;
    }
  });
  return seen;
}

/** Leaves out the query and fragment, which often hold private values. */
function shortUrl(url: string): string {
  return url.replace(/[?#].*$/s, "").slice(0, 500);
}

function clean(text: string, limit: number): string {
  return text.replace(/\u001b\[[0-9;]*m/g, "").slice(0, limit);
}

async function withTimeout(work: Promise<void>, ms: number): Promise<void> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`The step took longer than ${ms / 1000} seconds.`)), ms);
  });
  try {
    await Promise.race([work, timeout]);
  } finally {
    clearTimeout(timer);
  }
}
