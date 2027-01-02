import type { Database } from "@/lib/db/client";
import { checkSite } from "@/lib/nightly/check-site";
import { countCheck } from "@/lib/quick-check/limits";
import { storeReport } from "@/lib/reports/store-report";
import type { IncomingReport } from "@/lib/schemas/incoming-report";
import { createProject, deleteProject, getOwnProject, ProjectError } from "./manage";

type Options = { secret: string; check?: (url: string) => Promise<IncomingReport> };

/**
 * Saves a site and returns the page to open next. A nightly watch is checked at once, so its first report is ready.
 * An address that does not answer is not kept, because it is most likely a typing mistake.
 */
export async function connectSite(db: Database, ownerId: string, input: unknown, { secret, check = checkSite }: Options): Promise<string> {
  const id = await createProject(db, ownerId, input);
  const project = (await getOwnProject(db, ownerId, id))!;
  if (project.level !== 2) return `/projects/${id}/settings`;
  try {
    const limit = await countCheck(db, { visitor: ownerId, site: new URL(project.url).hostname, secret });
    if (limit) throw new ProjectError(limit);
    const report = await check(project.url);
    const attempts = report.checks[0]!.attempts;
    if (attempts.every((attempt) => attempt.status === null)) {
      throw new ProjectError(attempts[0]?.error ?? "The page did not open. Check the address.");
    }
    await db.transaction((tx) => storeReport(tx, { projectId: id, githubRunId: null, report }));
  } catch (error) {
    await deleteProject(db, ownerId, id);
    throw error;
  }
  return `/projects/${id}`;
}
