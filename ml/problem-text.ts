import type { CheckAttempt } from "@/lib/schemas/incoming-report";

/** The words the model reads: what the step was called and what the browser saw. */
export function problemText(step: string, attempt: CheckAttempt): string {
  const words = [
    `step ${step}`,
    `page status ${attempt.status ?? "none"}`,
    attempt.error ?? "",
    ...attempt.consoleErrors.slice(0, 5),
    ...attempt.failedRequests.slice(0, 5).map(({ method, url, reason }) => `request ${method} ${url} ${reason}`),
  ].join("\n");
  return words
    .replace(/https?:\/\/[^/\s"']+/g, "")
    // Status codes carry meaning. Other numbers do not.
    .replace(/\b\d+\b/g, (number) => (/^[2-5]\d\d$/.test(number) ? `status${number}` : ""))
    .toLowerCase();
}
