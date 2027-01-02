import { and, asc, eq, lt, or, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { projects, runs } from "@/lib/db/schema";
import { storeReport } from "@/lib/reports/store-report";
import type { IncomingReport } from "@/lib/schemas/incoming-report";
import { checkSite } from "./check-site";

export const MAX_SITES = 40;
const AT_ONCE = 5;
/** Stops a repeated call from checking twice, but still includes sites connected during the day. */
const MIN_GAP_MS = 6 * 60 * 60 * 1000;
/** Leaves time to finish before Vercel stops the function. */
const MAX_START_MS = 200_000;

type Options = { now?: Date; check?: (url: string) => Promise<IncomingReport> };

/** Checks every connected Level 2 site once a night, the longest-waiting first. */
export async function runNightly(db: Database, { now = new Date(), check = checkSite }: Options = {}) {
  const lastRun = sql`(select max(${runs.startedAt}) from ${runs} where ${runs.projectId} = ${projects.id})`;
  const waiting = await db
    .select({ id: projects.id, url: projects.url })
    .from(projects)
    .where(
      and(
        eq(projects.level, 2),
        eq(projects.isSample, false),
        or(sql`${lastRun} is null`, lt(lastRun, new Date(now.getTime() - MIN_GAP_MS))),
      ),
    )
    .orderBy(sql`${lastRun} asc nulls first`, asc(projects.id))
    .limit(MAX_SITES);

  const start = Date.now();
  const totals = { checked: 0, failed: 0 };
  const worker = async () => {
    while (waiting.length > 0 && Date.now() - start < MAX_START_MS) {
      const { id, url } = waiting.shift()!;
      try {
        const report = await check(url);
        await db.transaction((tx) => storeReport(tx, { projectId: id, githubRunId: null, report }));
        totals.checked++;
      } catch (error) {
        // One site must not stop the others.
        console.error(`The nightly check of project ${id} failed:`, error);
        totals.failed++;
      }
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, worker));
  return { ...totals, notReached: waiting.length };
}
