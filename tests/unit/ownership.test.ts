import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { checkSite } from "@/lib/nightly/check-site";
import { runNightly } from "@/lib/nightly/run-nightly";
import { getProject } from "@/lib/projects/get-project";
import { connectSite } from "@/lib/projects/connect-site";
import { createProject, deleteProject, getOwnProject, listOwnProjects, ownsStory, setProjectPublic } from "@/lib/projects/manage";
import { PROOF_PATH, proofText, provesOwnership } from "@/lib/projects/verify-site";
import type { Network } from "@/lib/quick-check/safe-fetch";
import { getReport } from "@/lib/reports/get-report";
import { storeReport } from "@/lib/reports/store-report";
import type { IncomingReport } from "@/lib/schemas/incoming-report";
import { getStory } from "@/lib/stories/load-stories";
import { publishStory } from "@/lib/stories/publish-story";

const db = drizzle({ client: new PGlite(), schema });
const site = { name: "Shop", url: "shop.example", level: "2", repo: "", branch: "" };

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
}, 30_000);

beforeEach(async () => {
  await db.delete(schema.users);
  await db.insert(schema.users).values(["asha", "ben"].map((id) => ({ id, name: id, email: `${id}@people.example` })));
});

function report(error: string | null): IncomingReport {
  const now = new Date().toISOString();
  const attempt = {
    passed: error === null, durationMs: 300, status: 200, error, consoleErrors: [],
    failedRequests: error ? [{ method: "POST", url: "https://shop.example/api/orders", reason: "status 500" }] : [],
  };
  const checks = [{ step: "Place an order", result: error ? ("failed" as const) : ("passed" as const), durationMs: 300, attempts: [attempt] }] satisfies IncomingReport["checks"];
  return { version: 1, status: "completed", startedAt: now, finishedAt: now, checks };
}

describe("private projects", () => {
  async function ashasNight() {
    const projectId = await createProject(db, "asha", site);
    const runId = (await storeReport(db, { projectId, githubRunId: null, report: report("private detail") }))!;
    const [story] = (await getOwnProject(db, "asha", projectId))!.stories;
    return { projectId, runId, storyId: story!.id };
  }

  it("shows everything to the owner and nothing to anyone else", async () => {
    const { projectId, runId, storyId } = await ashasNight();
    for (const viewer of ["ben", null]) {
      expect(await getProject(db, projectId, viewer)).toBeNull();
      expect(await getReport(db, runId, viewer)).toBeNull();
      expect(await getStory(db, storyId, viewer)).toBeNull();
    }
    expect((await getProject(db, projectId, "asha"))?.isOwner).toBe(true);
    expect((await getReport(db, runId, "asha"))?.stories).toHaveLength(1);
    const own = await getStory(db, storyId, "asha");
    expect(own?.story.text).toContain("private detail");
    expect(own?.story.ownerOnly).toMatchObject({ isPublished: false });
  });

  it("keeps private text private after the project and the story are public", async () => {
    const { projectId, runId, storyId } = await ashasNight();
    await setProjectPublic(db, "asha", projectId, true);
    expect((await getOwnProject(db, "asha", projectId))?.isPublic).toBe(false);
    await db.update(schema.projects).set({ verifiedAt: new Date() });
    await setProjectPublic(db, "asha", projectId, true);
    expect((await getReport(db, runId, "ben"))?.stories).toEqual([]);
    await publishStory(db, storyId);
    const seen = JSON.stringify([await getStory(db, storyId, "ben"), await getReport(db, runId), await getProject(db, projectId)]);
    expect(seen).toContain("Place an order");
    expect(seen).not.toContain("private detail");
    expect((await getProject(db, projectId, "ben"))?.isOwner).toBe(false);
  });

  it("lets nobody else change a project", async () => {
    const { projectId, storyId } = await ashasNight();
    await setProjectPublic(db, "ben", projectId, true);
    await deleteProject(db, "ben", projectId);
    expect(await getOwnProject(db, "ben", projectId)).toBeNull();
    expect(await ownsStory(db, "ben", storyId)).toBe(false);
    expect(await listOwnProjects(db, "ben")).toEqual([]);
    expect(await listOwnProjects(db, "asha")).toMatchObject([{ isPublic: false }]);
  });

  it("deletes the sites and reports with the account", async () => {
    await ashasNight();
    await db.delete(schema.users).where(eq(schema.users.id, "asha"));
    expect(await db.select().from(schema.projects)).toEqual([]);
    expect(await db.select().from(schema.stories)).toEqual([]);
  });
});

it("refuses bad projects and more than three", async () => {
  await expect(createProject(db, "asha", { ...site, url: "ftp://x.example" })).rejects.toThrow("http");
  await expect(createProject(db, "asha", { ...site, url: "https://me:pw@x.example" })).rejects.toThrow("sign-in");
  await expect(createProject(db, "asha", { ...site, level: "1" })).rejects.toThrow("level");
  await expect(createProject(db, "asha", { ...site, level: "3", repo: "x" })).rejects.toThrow("owner/name");
  for (let i = 0; i < 3; i++) await createProject(db, "asha", site);
  await expect(createProject(db, "asha", site)).rejects.toThrow("up to 3");
});

describe("connecting a site", () => {
  const secret = "only-for-tests";
  const link = { ...site, name: "", url: "https://www.shop.example/start" };

  it("needs only a link, and has a private report at once", async () => {
    const next = await connectSite(db, "asha", link, { secret, check: async () => report(null) });
    const [project] = await listOwnProjects(db, "asha");
    expect(next).toBe(`/projects/${project!.id}`);
    expect(project).toMatchObject({ name: "shop.example", isPublic: false });
    expect(project!.lastRun).toBeInstanceOf(Date);
  });

  it("does not keep an address that never answers", async () => {
    const silent = report("The site did not answer.");
    silent.checks[0]!.attempts[0]!.status = null;
    await expect(connectSite(db, "asha", link, { secret, check: async () => silent })).rejects.toThrow("did not answer");
    expect(await listOwnProjects(db, "asha")).toEqual([]);
  });

  it("does not check a repository project itself", async () => {
    const check = async () => expect.fail("This must not run.");
    expect(await connectSite(db, "asha", { ...site, level: "3", repo: "a/b" }, { secret, check })).toMatch(/settings$/);
  });
});

describe("the nightly watch", () => {
  let pages: Record<string, string> = {};
  const server = createServer((request, response) => {
    const body = pages[request.url!];
    response.writeHead(body === undefined ? 404 : 200, { "content-type": "text/html" }).end(body);
  });
  let url: string;
  const network: Network = { resolve: async () => ["127.0.0.1"], isAllowed: () => true, isPortAllowed: () => true };
  beforeAll(async () => {
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    url = `http://shop.example:${(server.address() as AddressInfo).port}/`;
  });
  afterAll(() => void server.close());

  it("accepts the right code in a file or a DNS record, and nothing else", async () => {
    const noRecords = async () => [];
    pages = { [PROOF_PATH]: `${proofText("abc")}\n` };
    expect(await provesOwnership(url, "abc", { network, readTxt: noRecords })).toBe(true);
    expect(await provesOwnership(url, "other", { network, readTxt: noRecords })).toBe(false);
    pages = {};
    const records = async (name: string) => (name === "_nightshift.shop.example" ? [["nightshift-", "verify=abc"]] : []);
    expect(await provesOwnership(url, "abc", { network, readTxt: records })).toBe(true);
    expect(await provesOwnership(url, "abc", { network, readTxt: noRecords })).toBe(false);
  });

  it("reports a healthy page, a broken link and a page that is down", async () => {
    pages = { "/": '<html lang="en"><title>x</title><a href="/a">A</a></html>', "/a": "ok" };
    expect((await checkSite(url, network)).checks.map((check) => check.result)).toEqual(["passed", "passed"]);
    delete pages["/a"];
    const broken = await checkSite(url, network);
    expect(broken.checks.map((check) => check.result)).toEqual(["passed", "failed"]);
    pages = {};
    const down = await checkSite(url, network);
    expect(down.checks.map((check) => [check.step, check.result])).toEqual([["Open the page", "failed"]]);

    const projectId = await createProject(db, "asha", site);
    await storeReport(db, { projectId, githubRunId: null, report: broken });
    expect((await getOwnProject(db, "asha", projectId))!.stories).toMatchObject([{ group: "broken_link" }]);
  });

  it("checks every Level 2 site without any proof, once a night, and survives a failure", async () => {
    const add = async (ownerId: string, name: string, level = "2") => {
      await createProject(db, ownerId, { ...site, name, level, repo: "a/b", url: `${name}.example` });
    };
    await add("asha", "good");
    await add("asha", "repo", "3");
    await add("ben", "crash");
    const visited: string[] = [];
    const check = async (address: string) => {
      visited.push(new URL(address).hostname);
      if (address.includes("crash")) throw new Error("Expected in this test");
      return report(null);
    };
    expect(await runNightly(db, { check })).toEqual({ checked: 1, failed: 1, notReached: 0 });
    expect(visited.sort()).toEqual(["crash.example", "good.example"]);
    expect(await runNightly(db, { check })).toEqual({ checked: 0, failed: 1, notReached: 0 });
  });
});
