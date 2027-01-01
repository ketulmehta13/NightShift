import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getCity, type Building } from "@/lib/city/get-city";
import { createReplay, describeFrame, viewAt } from "@/lib/city/replay";
import * as schema from "@/lib/db/schema";
import { seedSampleReport } from "@/lib/reports/sample-report";

const db = drizzle({ client: new PGlite(), schema });
const night = new Date("2027-01-02T02:00:00Z");
const morning = new Date("2027-01-02T08:00:00Z");

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
}, 30_000);
beforeEach(async () => {
  await db.delete(schema.projects);
});

type Result = "passed" | "failed" | "unstable";
async function addProject(name: string, isPublic = true) {
  const [project] = await db.insert(schema.projects).values({ name, url: "https://site.example", isPublic }).returning();
  return project!.id;
}
async function addRun(projectId: string, results: Record<string, Result>, change: object = {}, problemId?: string) {
  const [run] = await db
    .insert(schema.runs)
    .values({ projectId, startedAt: night, finishedAt: night, status: "completed", ...change })
    .returning();
  const rows = Object.entries(results).map(([step, result], position) => ({
    runId: run!.id,
    step,
    result,
    position,
    attempts: 1,
    problemId: result === "failed" ? problemId : undefined,
  }));
  if (rows.length > 0) await db.insert(schema.checks).values(rows);
  return run!.id;
}
const only = async () => {
  const city = await getCity(db, morning);
  expect(city).toHaveLength(1);
  return city[0]!;
};

describe("a building", () => {
  it.each<[Record<string, Result>, object, Building["state"]]>([
    [{ Home: "passed", Save: "passed" }, {}, "working"],
    [{ Home: "passed", Save: "failed" }, {}, "problem"],
    [{ Home: "passed", Save: "unstable" }, {}, "unstable"],
    [{}, {}, "stopped"],
    [{ Home: "passed" }, { status: "failed" }, "stopped"],
    [{}, { status: "running", startedAt: new Date("2027-01-02T07:50:00Z") }, "running"],
    // A run that never ended must not look live for ever.
    [{}, { status: "running" }, "stopped"],
  ])("with %o and %o is %s", async (results, change, state) => {
    await addRun(await addProject("Site"), results, change);
    expect((await only()).state).toBe(state);
  });

  it("is unchecked before its first run", async () => {
    await addProject("Site");
    expect(await only()).toMatchObject({ state: "unchecked", run: null, floors: [] });
  });

  it("shows only the newest run, and never a private project", async () => {
    const id = await addProject("Site");
    await addRun(id, { Home: "failed" }, { startedAt: new Date("2027-01-01T02:00:00Z") });
    await addRun(id, { Home: "passed" });
    await addRun(await addProject("Secret", false), { Home: "failed" });
    expect(await only()).toMatchObject({ name: "Site", state: "working" });
  });

  it("keeps an unpublished story and its fixes out", async () => {
    const id = await addProject("Site");
    const [problem] = await db
      .insert(schema.problems)
      .values({
        projectId: id, fingerprint: "f", group: "api_error", severity: "high",
        firstSeen: night, lastSeen: night, status: "fix_proposed",
      })
      .returning();
    const runId = await addRun(id, { Save: "failed" }, {}, problem!.id);
    await db.insert(schema.fixes).values({ problemId: problem!.id, runId, attempts: 2, outcome: "pull_request" });
    await db
      .insert(schema.stories)
      .values({ runId, problemId: problem!.id, headline: "Private headline", privateText: "x", publicText: "x" });
    expect(await only()).toMatchObject({ state: "problem", attempts: 0, stories: [] });

    await db.update(schema.stories).set({ publishedAt: night });
    expect(await only()).toMatchObject({ state: "fix_proposed", attempts: 2, stories: [{ headline: "Private headline" }] });

    const fixedRun = await addRun(id, { Save: "passed" }, { startedAt: new Date("2027-01-02T07:00:00Z") });
    await db.update(schema.problems).set({ status: "fixed", fixedRunId: fixedRun });
    expect(await only()).toMatchObject({ state: "fixed", floors: [{ step: "Save", repaired: true }] });
  });
});

describe("the replay", () => {
  it("retells the sample: dark windows, smoke and one step per attempt", async () => {
    await seedSampleReport(db);
    const city = await getCity(db, morning);
    const frames = createReplay(city);
    expect(frames.map((frame) => describeFrame(city[0]!, frame))).toEqual([
      "Checking Demo Notes.",
      "Demo Notes: “Save a note” failed.",
      "Demo Notes: fix attempt 1 did not solve it.",
      "Demo Notes: fix attempt 2 passed every test.",
    ]);
    expect(frames.map((frame) => viewAt(city[0]!, 0, frame))).toMatchObject([
      { lights: ["off", "off"], smoke: false, scaffold: null, lamp: "here" },
      { lights: ["on", "off"], smoke: true, scaffold: null },
      { lights: ["on", "off"], smoke: true, scaffold: 1 },
      { lights: ["on", "off"], smoke: true, scaffold: 2 },
    ]);
    // The fix is not merged, so the window stays dark when the replay ends.
    expect(viewAt(city[0]!, 0, null)).toMatchObject({ lights: ["on", "off"], scaffold: 2 });
  });

  it("drops the scaffolding and turns the lights on only for a fixed problem", () => {
    const building: Building = {
      id: "1", name: "Site", isSample: false, run: { id: "r", startedAt: night }, state: "fixed", attempts: 1, stories: [],
      floors: [{ step: "Save", result: "passed", repaired: true }],
    };
    const frames = createReplay([building]);
    expect(frames.map((frame) => viewAt(building, 0, frame))).toMatchObject([
      { lights: ["off"], scaffold: null },
      { lights: ["off"], smoke: true, scaffold: null },
      { lights: ["off"], smoke: true, scaffold: 1 },
      { lights: ["on"], smoke: false, scaffold: null },
    ]);
  });

  it("has nothing to retell for a live or unchecked building", () => {
    const building: Building = {
      id: "1", name: "Site", isSample: false, run: null, state: "unchecked", attempts: 0, stories: [], floors: [],
    };
    expect(createReplay([building, { ...building, state: "running", run: { id: "r", startedAt: night } }])).toEqual([]);
  });
});
