import { createHash } from "node:crypto";
import type { problemGroup, severity } from "@/lib/db/schema";
import type { CheckAttempt, IncomingReport } from "@/lib/schemas/incoming-report";

type Check = IncomingReport["checks"][number];
export type Group = (typeof problemGroup.enumValues)[number];
type Severity = (typeof severity.enumValues)[number];

const severities: Record<Group, Severity> = {
  page_down: "high",
  api_error: "high",
  login: "high",
  broken_link: "medium",
  interface_error: "medium",
  slow_page: "low",
  accessibility: "medium",
  other: "medium",
};

const headlines: Record<Group, (step: string) => string> = {
  page_down: (step) => `A page did not load during “${step}”`,
  api_error: (step) => `“${step}” stopped with a server error`,
  login: (step) => `Signing in failed during “${step}”`,
  broken_link: (step) => `“${step}” led to a missing page`,
  interface_error: (step) => `“${step}” did not work as expected`,
  slow_page: (step) => `“${step}” was slow`,
  accessibility: (step) => `“${step}” is hard to use for some visitors`,
  other: (step) => `“${step}” failed`,
};

const explanations: Record<Group, string> = {
  page_down: "The page itself could not be loaded, so visitors probably saw an error instead.",
  api_error: "The page opened, but the server answered one of its requests with an error.",
  login: "The site refused access, so people may be unable to sign in or reach their account.",
  broken_link: "The address the step opened no longer exists on the site.",
  interface_error: "Something the step needed on the page was missing, changed or did not respond in time.",
  slow_page: "The page took much longer than usual.",
  accessibility: "Part of the page cannot be used with a keyboard or a screen reader.",
  other: "The cause is not clear from the check alone.",
};

/** Describes a failed check with fixed rules. A trained model did worse on a new site, see ml/README.md. */
export function describeProblem(check: Check) {
  const failures = check.attempts.filter((attempt) => !attempt.passed);
  const causes = failures.map((attempt) => findCause(check.step, attempt));
  const cause = mostCommon(causes);
  const example = failures[causes.indexOf(cause)]!;
  const { group } = cause;
  const times = `The “${check.step}” step failed ${failures.length} times out of ${check.attempts.length}.`;

  return {
    group,
    severity: severities[group],
    fingerprint: hash(cause),
    headline: headlines[group](check.step),
    // Leaves out addresses and raw errors, in case the owner publishes it.
    publicText: `${times} ${explanations[group]}`,
    privateText: [
      `${times} ${explanations[group]}`,
      example.error ? `Error: ${example.error}` : null,
      ...example.failedRequests.slice(0, 5).map((r) => `Request: ${r.method} ${r.url} (${r.reason})`),
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

/** A step that works, but much slower than on other nights. */
export function describeSlowStep(step: string, durationMs: number, usualMs: number) {
  const text = `The “${step}” step works, but took ${durationMs} ms. It usually takes about ${usualMs} ms.`;
  return {
    group: "slow_page" as const,
    severity: severities.slow_page,
    fingerprint: hash({ group: "slow_page", key: step }),
    headline: `“${step}” was much slower than usual`,
    publicText: text,
    privateText: text,
  };
}

const hash = ({ group, key }: Cause) => createHash("sha256").update(`${group}|${key}`).digest("hex").slice(0, 32);

type Cause = { group: Group; key: string };

/** The key must stay the same on every night that has the same fault. */
function findCause(step: string, attempt: CheckAttempt): Cause {
  const { status, failedRequests } = attempt;
  const error = attempt.error ?? "";
  const aboutLogin = (text: string) => /\b(log-?in|sign-?in|log in|sign in|auth|session)\b/i.test(text);

  if (status !== null && status >= 400) {
    const page = failedRequests.find((request) => request.reason === `status ${status}`);
    const key = page ? normalise(page.url) : step;
    if (status >= 500) return { group: "page_down", key };
    if (status === 401 || status === 403) return { group: "login", key };
    if (status === 404 || status === 410) return { group: "broken_link", key };
  }
  // The whole site is unreachable, so every step shares one problem.
  if (/net::ERR_|page\.goto: Timeout/.test(error)) return { group: "page_down", key: "unreachable" };

  const serverError = failedRequests.find((request) => /^status 5\d\d$/.test(request.reason));
  if (serverError) {
    const key = `${serverError.method} ${normalise(serverError.url)}`;
    return { group: aboutLogin(serverError.url) ? "login" : "api_error", key };
  }
  if (aboutLogin(step)) return { group: "login", key: step };
  if (/locator|expect\(|timeout|longer than/i.test(error)) return { group: "interface_error", key: step };
  return { group: "other", key: `${step}|${normalise(error.split("\n")[0]!)}` };
}

/** Replaces the parts that change between nights, such as IDs and numbers. */
function normalise(text: string): string {
  return text.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/gi, ":id").replace(/\d+/g, ":n");
}

function mostCommon(causes: Cause[]): Cause {
  const count = (cause: Cause) =>
    causes.filter((other) => other.group === cause.group && other.key === cause.key).length;
  return causes.reduce((best, cause) => (count(cause) > count(best) ? cause : best));
}
