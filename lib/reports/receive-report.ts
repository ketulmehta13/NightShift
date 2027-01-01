import { and, eq, isNull } from "drizzle-orm";
import type { JWTVerifyGetKey } from "jose";
import type { Database } from "@/lib/db/client";
import { checks, projects, runs } from "@/lib/db/schema";
import { recordFixes } from "@/lib/problems/record-fixes";
import { recordProblems } from "@/lib/problems/record-problems";
import { sanitize } from "@/lib/reports/sanitize";
import { verifyWorkflowToken } from "@/lib/reports/verify-token";
import { incomingReportSchema, MAX_REPORT_BYTES } from "@/lib/schemas/incoming-report";

type Result = { status: number; body: { error: string } | { runId: string; stored: boolean } };

const ALLOWED_EVENTS = new Set(["schedule", "workflow_dispatch"]);
const MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_CLOCK_DRIFT_MS = 5 * 60 * 1000;

const fail = (status: number, error: string): Result => ({ status, body: { error } });

/** Checks who sent the report before reading it, then validates, cleans and stores it. */
export async function receiveReport(
  request: Request,
  { db, keys }: { db: () => Database; keys: JWTVerifyGetKey },
): Promise<Result> {
  const token = /^Bearer (\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  if (!token) return fail(401, "Send a GitHub Actions token.");
  const claims = await verifyWorkflowToken(token, keys);
  if (!claims) return fail(401, "The token is not valid.");

  const [project] = await db()
    .select({ id: projects.id, branch: projects.branch })
    .from(projects)
    .where(eq(projects.repoId, claims.repository_id));
  if (!project) return fail(403, "This repository is not connected.");
  if (claims.ref !== `refs/heads/${project.branch}`) return fail(403, "Reports must come from the main branch.");
  if (!ALLOWED_EVENTS.has(claims.event_name)) return fail(403, "This workflow trigger is not allowed.");

  const text = await readLimited(request, MAX_REPORT_BYTES);
  if (text === null) return fail(413, "The report is too large.");
  const parsed = incomingReportSchema.safeParse(parseJson(text));
  if (!parsed.success) return fail(400, "The report does not have the expected shape.");

  const pullRequests = `https://github.com/${claims.repository}/pull/`.toLowerCase();
  const links = (parsed.data.fixes ?? []).flatMap((fix) => fix.prUrl ?? []);
  if (!links.every((link) => link.toLowerCase().startsWith(pullRequests))) {
    return fail(400, "A pull request link belongs to another repository.");
  }

  const report = sanitize(parsed.data);
  const startedAt = new Date(report.startedAt);
  const finishedAt = new Date(report.finishedAt);
  const now = Date.now();
  if (startedAt.getTime() < now - MAX_AGE_MS || finishedAt.getTime() > now + MAX_CLOCK_DRIFT_MS) {
    return fail(400, "The report times are not recent.");
  }

  return db().transaction(async (tx) => {
    const [run] = await tx
      .insert(runs)
      .values({
        projectId: project.id,
        githubRunId: claims.run_id,
        startedAt,
        finishedAt,
        status: report.status,
      })
      .onConflictDoNothing({ target: runs.githubRunId })
      .returning({ id: runs.id });

    if (!run) {
      const [existing] = await tx
        .select({ id: runs.id })
        .from(runs)
        .where(and(eq(runs.githubRunId, claims.run_id), eq(runs.projectId, project.id)));
      return existing
        ? { status: 200, body: { runId: existing.id, stored: false } }
        : fail(409, "This run belongs to another project.");
    }

    if (report.checks.length > 0) {
      await tx.insert(checks).values(
        report.checks.map((check, position) => ({
          runId: run.id,
          position,
          step: check.step,
          result: check.result,
          attempts: check.attempts.length,
          durationMs: check.durationMs,
          details: { attempts: check.attempts },
        })),
      );
    }
    await recordProblems(tx, { projectId: project.id, runId: run.id, startedAt, checks: report.checks });
    await recordFixes(tx, run.id, report.fixes ?? []);
    // A valid signed report proves control of the repository.
    await tx
      .update(projects)
      .set({ verifiedAt: new Date() })
      .where(and(eq(projects.id, project.id), isNull(projects.verifiedAt)));
    return { status: 201, body: { runId: run.id, stored: true } };
  });
}

/** Stops reading as soon as the limit is passed, whatever Content-Length claims. */
async function readLimited(request: Request, limit: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return text + decoder.decode();
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      return null;
    }
    text += decoder.decode(value, { stream: true });
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
