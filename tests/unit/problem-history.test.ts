import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { describeProblem } from "@/lib/problems/describe-problem";
import { recordProblems } from "@/lib/problems/record-problems";
import { getProject, hasMissedTwoNights } from "@/lib/projects/get-project";
import { listPublicPages } from "@/lib/public-pages";
import { getReport } from "@/lib/reports/get-report";
import { SAMPLE_PROJECT_ID, seedSampleReport } from "@/lib/reports/sample-report";
import { summariseReport } from "@/lib/reports/summarise-report";
import type { CheckAttempt, IncomingReport } from "@/lib/schemas/incoming-report";
import { judgeSpeed } from "@/lib/speed/detect-slow";
import { publishStory, unpublishStory } from "@/lib/stories/publish-story";
import { getStory } from "@/lib/stories/load-stories";

type Check = IncomingReport["checks"][number];
const db = drizzle({ client: new PGlite(), schema });
let projectId: string;

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
}, 30_000);

beforeEach(async () => {
  await db.delete(schema.projects);
  const [project] = await db
    .insert(schema.projects)
    .values({ name: "Site", url: "https://site.example", isPublic: true })
    .returning();
  projectId = project!.id;
});

const attempt = (change: Partial<CheckAttempt> = {}): CheckAttempt => ({
  passed: false,
  durationMs: 500,
  status: 200,
  error: "expect(locator).toBeVisible() failed",
  consoleErrors: [],
  failedRequests: [],
  ...change,
});
const failed = (step: string, change?: Partial<CheckAttempt>): Check => ({
  step,
  result: "failed",
  durationMs: 500,
  attempts: [attempt(change), attempt(change), attempt(change)],
});
const passed = (step: string): Check => ({
  step,
  result: "passed",
  durationMs: 300,
  attempts: [attempt({ passed: true, error: null })],
});
const unstable = (step: string): Check => ({
  step,
  result: "unstable",
  durationMs: 300,
  attempts: [attempt(), attempt({ passed: true }), attempt({ passed: true })],
});
const saveError = (id: number): Partial<CheckAttempt> => ({
  error: `POST https://site.example/api/notes/${id} returned status 500.`,
  failedRequests: [{ method: "POST", url: `https://site.example/api/notes/${id}`, reason: "status 500" }],
});

/** Stores one night the way the report API does, after the token checks. */
async function night(day: number, results: Check[]) {
  const startedAt = new Date(Date.UTC(2027, 0, day, 2));
  const [run] = await db
    .insert(schema.runs)
    .values({ projectId, startedAt, finishedAt: startedAt, status: "completed" })
    .returning();
  await db.insert(schema.checks).values(
    results.map((check, position) => ({
      runId: run!.id,
      position,
      step: check.step,
      result: check.result,
      attempts: check.attempts.length,
      durationMs: check.durationMs,
    })),
  );
  await recordProblems(db, { projectId, runId: run!.id, startedAt, checks: results });
  return run!.id;
}
const onlyStory = async () => {
  const rows = await db.select().from(schema.stories);
  expect(rows).toHaveLength(1);
  return rows[0]!;
};
const onlyProblem = async () => {
  const rows = await db.select().from(schema.problems);
  expect(rows).toHaveLength(1);
  return rows[0]!;
};

describe("the same problem on two nights", () => {
  it("is one story, shown in both reports once published", async () => {
    const first = await night(1, [passed("Open home"), failed("Save", saveError(17))]);
    const second = await night(2, [passed("Open home"), failed("Save", saveError(18))]);

    const story = await onlyStory();
    expect(await onlyProblem()).toMatchObject({
      group: "api_error",
      status: "open",
      firstSeen: new Date(Date.UTC(2027, 0, 1, 2)),
      lastSeen: new Date(Date.UTC(2027, 0, 2, 2)),
    });

    await publishStory(db, story.id);
    for (const runId of [first, second]) {
      const report = await getReport(db, runId);
      expect(report?.stories).toMatchObject([{ id: story.id, timesSeen: 2 }]);
      expect(summariseReport(report!)).toMatchObject({ headline: story.headline, decisions: [{ id: story.id }] });
    }
    expect((await getStory(db, story.id))?.nights.map((n) => n.runId)).toEqual([second, first]);
  });

  it("keeps different problems apart", async () => {
    await night(1, [failed("Save", saveError(1)), failed("Search")]);
    expect(await db.$count(schema.problems)).toBe(2);
    expect(await db.$count(schema.stories)).toBe(2);
  });

  it("treats an unreachable site as one problem, whatever the step", async () => {
    const down = { status: null, error: "page.goto: net::ERR_CONNECTION_REFUSED" };
    await night(1, [failed("Open home", down), failed("Search", down)]);
    expect(await onlyProblem()).toMatchObject({ group: "page_down", severity: "high" });
  });
});

describe("a fixed problem", () => {
  it("is marked fixed when the step passes, and open if it returns", async () => {
    await night(1, [failed("Save")]);
    const fixedRun = await night(2, [passed("Save")]);
    expect(await onlyProblem()).toMatchObject({ status: "fixed", fixedRunId: fixedRun });
    await publishStory(db, (await onlyStory()).id);
    const report = await getReport(db, fixedRun);
    expect(summariseReport(report!)).toMatchObject({ headline: "1 problem is fixed", broke: [], decisions: [] });

    await night(3, [failed("Save")]);
    expect(await onlyProblem()).toMatchObject({ status: "open", fixedRunId: null });
  });

  it("stays open when the step is unstable or did not run", async () => {
    await night(1, [failed("Save")]);
    await night(2, [unstable("Save")]);
    await night(3, [passed("Open home")]);
    expect((await onlyProblem()).status).toBe("open");
  });

  it("keeps an ignored problem ignored", async () => {
    await night(1, [failed("Save")]);
    await db.update(schema.problems).set({ status: "ignored" });
    await night(2, [failed("Save")]);
    expect((await onlyProblem()).status).toBe("ignored");
  });
});

it("does not call an unstable check a problem", async () => {
  await night(1, [unstable("Save")]);
  expect(await db.$count(schema.problems)).toBe(0);
});

describe("privacy", () => {
  it("keeps a new story private everywhere until it is published", async () => {
    const runId = await night(1, [failed("Save", saveError(1))]);
    const { id, publishedAt } = await onlyStory();
    expect(publishedAt).toBeNull();
    const hidden = async () => {
      expect((await getReport(db, runId))?.stories).toEqual([]);
      expect(await getStory(db, id)).toBeNull();
      expect((await getProject(db, projectId))?.stories).toEqual([]);
      expect((await listPublicPages(db)).map((page) => page.path)).not.toContain(`/stories/${id}`);
    };
    await hidden();
    await publishStory(db, id);
    const shown = await getStory(db, id);
    expect(shown?.story.text).toContain("failed 3 times out of 3");
    expect(JSON.stringify(shown)).not.toContain("/api/notes");
    expect((await listPublicPages(db)).map((page) => page.path)).toContain(`/stories/${id}`);
    await unpublishStory(db, id);
    await hidden();
  });

  it("hides a private project, and refuses to publish its stories", async () => {
    await night(1, [failed("Save")]);
    const { id } = await onlyStory();
    await publishStory(db, id);
    await db.update(schema.projects).set({ isPublic: false });
    expect(await getStory(db, id)).toBeNull();
    expect(await getProject(db, projectId)).toBeNull();
    expect(await listPublicPages(db)).toEqual(
      ["/", "/check", "/city", "/connect", "/how-we-measure"].map((path) => ({ path })),
    );
    await expect(publishStory(db, id)).rejects.toThrow("private");
  });

  it("refuses to publish a login problem before it is fixed", async () => {
    await night(1, [failed("Log in")]);
    const { id } = await onlyStory();
    await expect(publishStory(db, id)).rejects.toThrow("after it is fixed");
    await night(2, [passed("Log in")]);
    await publishStory(db, id);
    expect(await getStory(db, id)).not.toBeNull();
  });
});

it("finds the group of a problem with fixed rules", () => {
  const groupOf = (step: string, change: Partial<CheckAttempt>) => describeProblem(failed(step, change)).group;
  expect(groupOf("Open home", { status: 503 })).toBe("page_down");
  expect(groupOf("Open help", { status: 404 })).toBe("broken_link");
  expect(groupOf("Open account", { status: 403 })).toBe("login");
  expect(groupOf("Save", saveError(1))).toBe("api_error");
  expect(groupOf("Sign in", {})).toBe("login");
  expect(groupOf("Search", {})).toBe("interface_error");
  expect(groupOf("Search", { error: "The list is empty" })).toBe("other");
});

it("warns after two missed nights, not one", () => {
  const now = new Date("2027-01-10T08:00:00Z");
  expect(hasMissedTwoNights(new Date("2027-01-09T02:00:00Z"), now)).toBe(false);
  expect(hasMissedTwoNights(new Date("2027-01-08T02:00:00Z"), now)).toBe(true);
  expect(hasMissedTwoNights(undefined, now)).toBe(false);
});

it("keeps speed points for passed checks only, oldest first", async () => {
  await night(1, [passed("Open home")]);
  await night(2, [failed("Open home")]);
  await night(3, [passed("Open home")]);
  const project = await getProject(db, projectId);
  expect(project?.speed[0]?.points.map((point) => point.startedAt.getUTCDate())).toEqual([1, 3]);
  expect(project?.history.map((run) => run.failed)).toEqual([0, 1, 0]);
});

it("leaves samples out of the sitemap", async () => {
  await seedSampleReport(db);
  const paths = (await listPublicPages(db)).map((page) => page.path);
  expect(paths).not.toContain(`/projects/${SAMPLE_PROJECT_ID}`);
  expect(await db.select().from(schema.projects).where(eq(schema.projects.isSample, true))).toHaveLength(1);
});

describe("speed", () => {
  it("learns for 14 nights, then needs both an unusual and a 300 ms difference", () => {
    const steady = [500, 510, 490, 505, 495, 500, 520, 480, 500, 510, 490, 505, 495, 500];
    expect(judgeSpeed(5000, steady.slice(1))).toEqual({ kind: "learning", nights: 13 });
    expect(judgeSpeed(900, steady).kind).toBe("slow");
    // Unusual for this step, but only 200 ms.
    expect(judgeSpeed(700, steady).kind).toBe("normal");
    // 400 ms more, but this step always varies that much.
    const noisy = [500, 1500, 700, 1300, 900, 1100, 500, 1500, 700, 1300, 900, 1100, 1000, 1000];
    expect(judgeSpeed(1400, noisy).kind).toBe("normal");
  });

  it("reports a slow step as a problem until it is fast again", async () => {
    const timed = (durationMs: number) => [{ ...passed("Open home"), durationMs }];
    for (let day = 1; day <= 14; day++) await night(day, timed(300 + day));
    expect(await db.$count(schema.problems)).toBe(0);
    await night(15, timed(1200));
    expect(await onlyProblem()).toMatchObject({ group: "slow_page", status: "open", severity: "low" });
    expect((await onlyStory()).headline).toContain("slower than usual");
    await night(16, timed(1210));
    expect((await onlyProblem()).status).toBe("open");
    await night(17, timed(310));
    expect((await onlyProblem()).status).toBe("fixed");
  });
});
