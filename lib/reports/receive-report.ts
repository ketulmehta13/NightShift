import { and, eq, isNull, or } from "drizzle-orm";
import type { JWTVerifyGetKey } from "jose";
import { z } from "zod";
import type { Database } from "@/lib/db/client";
import { projects, runs } from "@/lib/db/schema";
import { sanitize } from "@/lib/reports/sanitize";
import { storeReport } from "@/lib/reports/store-report";
import { verifyWorkflowToken, type WorkflowClaims } from "@/lib/reports/verify-token";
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

  const project = await findProject(db(), request.headers.get("x-nightshift-project"), claims);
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
    const runId = await storeReport(tx, { projectId: project.id, githubRunId: claims.run_id, report });
    if (!runId) {
      const [existing] = await tx
        .select({ id: runs.id })
        .from(runs)
        .where(and(eq(runs.githubRunId, claims.run_id), eq(runs.projectId, project.id)));
      return existing
        ? { status: 200, body: { runId: existing.id, stored: false } }
        : fail(409, "This run belongs to another project.");
    }
    // A valid signed report proves control of the repository.
    await tx
      .update(projects)
      .set({ verifiedAt: new Date(), repoId: claims.repository_id })
      .where(and(eq(projects.id, project.id), isNull(projects.verifiedAt)));
    return { status: 201, body: { runId, stored: true } };
  });
}

/**
 * A workflow that names its project can only reach one whose owner typed this repository's
 * name. After the first report the numeric ID decides, because names can be reused.
 */
async function findProject(db: Database, projectId: string | null, claims: WorkflowClaims) {
  const isThisRepository = eq(projects.repoId, claims.repository_id);
  const isWaiting = and(isNull(projects.repoId), eq(projects.level, 3), eq(projects.repoName, claims.repository.toLowerCase()));
  if (projectId !== null && !z.uuid().safeParse(projectId).success) return undefined;
  const [project] = await db
    .select({ id: projects.id, branch: projects.branch })
    .from(projects)
    .where(projectId === null ? isThisRepository : and(eq(projects.id, projectId), or(isThisRepository, isWaiting)));
  return project;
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
