import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { getPublicReport } from "@/lib/reports/get-report";
import { SAMPLE_PROJECT_ID, seedSampleReport } from "@/lib/reports/sample-report";
import { SAMPLE_RUN_ID } from "@/lib/site-config";

const db = drizzle({ client: new PGlite(), schema });

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
}, 30_000);

beforeEach(async () => {
  await seedSampleReport(db);
});

describe("getPublicReport", () => {
  it("returns the sample report, marked as a sample", async () => {
    const report = await getPublicReport(db, SAMPLE_RUN_ID);
    expect(report).toMatchObject({ projectName: "Demo Notes", isSample: true, status: "completed" });
    expect(report?.checks).toHaveLength(2);
    expect(report?.stories[0]).toMatchObject({
      group: "api_error",
      status: "fix_proposed",
      fix: { attempts: 2, outcome: "pull_request", prUrl: null },
    });
  });

  it("never includes private text or raw check details", async () => {
    const json = JSON.stringify(await getPublicReport(db, SAMPLE_RUN_ID));
    expect(json).not.toContain("POST /api/notes");
    expect(json).not.toContain("details");
  });

  it("hides every run of a private project", async () => {
    await db.update(schema.projects).set({ isPublic: false });
    expect(await getPublicReport(db, SAMPLE_RUN_ID)).toBeNull();
  });

  it("hides a story with no publish date, and one with no public text", async () => {
    await db.update(schema.stories).set({ publishedAt: null });
    expect((await getPublicReport(db, SAMPLE_RUN_ID))?.stories).toEqual([]);
    await db.update(schema.stories).set({ publishedAt: new Date(), publicText: null });
    expect((await getPublicReport(db, SAMPLE_RUN_ID))?.stories).toEqual([]);
  });

  it("returns null for unknown and malformed IDs", async () => {
    expect(await getPublicReport(db, "11111111-1111-4111-8111-111111111111")).toBeNull();
    expect(await getPublicReport(db, "' or 1=1 --")).toBeNull();
  });

  it("rejects a pull request link that is not on GitHub", async () => {
    await db.update(schema.fixes).set({ prUrl: "javascript:alert(1)" });
    await expect(getPublicReport(db, SAMPLE_RUN_ID)).rejects.toThrow();
  });
});

describe("database rules", () => {
  it("rejects a second run with the same GitHub run ID", async () => {
    const duplicate = db.insert(schema.runs).values({
      projectId: SAMPLE_PROJECT_ID,
      githubRunId: "sample-run-1",
      startedAt: new Date(),
      status: "completed",
    });
    await expect(duplicate).rejects.toMatchObject({ cause: { code: "23505" } });
  });

  it("rejects the same fingerprint twice in one project", async () => {
    const duplicate = db.insert(schema.problems).values({
      projectId: SAMPLE_PROJECT_ID,
      fingerprint: "sample-save-note-500",
      group: "api_error",
      severity: "high",
      firstSeen: new Date(),
      lastSeen: new Date(),
    });
    await expect(duplicate).rejects.toMatchObject({ cause: { code: "23505" } });
  });

  it("makes new projects private", async () => {
    const [project] = await db
      .insert(schema.projects)
      .values({ name: "Private", url: "https://private.example" })
      .returning();
    expect(project).toMatchObject({ isPublic: false, isSample: false });
    await db.delete(schema.projects).where(eq(schema.projects.id, project!.id));
  });
});

describe("seedSampleReport", () => {
  it("can run twice and leaves other projects alone", async () => {
    await db.insert(schema.projects).values({ name: "Real", url: "https://real.example" });
    await seedSampleReport(db);
    expect(await db.$count(schema.runs)).toBe(1);
    expect(await db.$count(schema.stories)).toBe(1);
    expect(await db.$count(schema.projects)).toBe(2);
    await db.delete(schema.projects).where(eq(schema.projects.name, "Real"));
  });
});
