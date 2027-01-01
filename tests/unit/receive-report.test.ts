import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, type JWTVerifyGetKey } from "jose";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";
import { getLatestPublicRun } from "@/lib/reports/get-latest-report";
import { getReport } from "@/lib/reports/get-report";
import { receiveReport } from "@/lib/reports/receive-report";
import { seedSampleReport } from "@/lib/reports/sample-report";
import { GITHUB_ISSUER } from "@/lib/reports/verify-token";
import { MAX_REPORT_BYTES } from "@/lib/schemas/incoming-report";
import { siteConfig } from "@/lib/site-config";

type Key = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];

const db = drizzle({ client: new PGlite(), schema });
let signingKey: Key;
let strangerKey: Key;
let keys: JWTVerifyGetKey;

const goodClaims = {
  repository_id: "42",
  repository: "owner/site",
  run_id: "1001",
  ref: "refs/heads/main",
  event_name: "schedule",
};

beforeAll(async () => {
  await migrate(db, { migrationsFolder: "drizzle" });
  const pair = await generateKeyPair("RS256");
  signingKey = pair.privateKey;
  strangerKey = (await generateKeyPair("RS256")).privateKey;
  keys = createLocalJWKSet({ keys: [{ ...(await exportJWK(pair.publicKey)), kid: "test", alg: "RS256" }] });
}, 30_000);

beforeEach(async () => {
  await db.delete(schema.projects);
  await db.insert(schema.projects).values({
    name: "Site",
    url: "https://site.example",
    repoId: "42",
    level: 3,
    isPublic: true,
  });
});

function makeReport(error: string | null = null) {
  const now = Date.now();
  return {
    version: 1,
    status: "completed",
    startedAt: new Date(now - 60_000).toISOString(),
    finishedAt: new Date(now).toISOString(),
    checks: [
      {
        step: "Open home",
        result: "passed",
        durationMs: 300,
        attempts: [
          { passed: true, durationMs: 300, status: 200, error, consoleErrors: [], failedRequests: [] },
        ],
      },
    ],
  };
}

type TokenOptions = { claims?: object; issuer?: string; audience?: string; key?: Key; issuedAt?: number; lifetime?: number };

function makeToken({ claims, issuer, audience, key, issuedAt, lifetime = 300 }: TokenOptions = {}) {
  const iat = issuedAt ?? Math.floor(Date.now() / 1000);
  return new SignJWT({ ...goodClaims, ...claims })
    .setProtectedHeader({ alg: "RS256", kid: "test" })
    .setIssuer(issuer ?? GITHUB_ISSUER)
    .setAudience(audience ?? siteConfig.url)
    .setIssuedAt(iat)
    .setExpirationTime(iat + lifetime)
    .sign(key ?? signingKey);
}

async function send(body: unknown, options: TokenOptions | null = {}, project?: string) {
  const request = new Request("https://test.example/api/reports", {
    method: "POST",
    headers: {
      ...(options && { Authorization: `Bearer ${await makeToken(options)}` }),
      ...(project && { "X-NightShift-Project": project }),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return receiveReport(request, { db: () => db, keys });
}

it("stores a valid report, which a visitor can then read", async () => {
  const result = await send(makeReport());
  expect(result).toMatchObject({ status: 201, body: { stored: true } });
  const latest = await getLatestPublicRun(db);
  expect(result.body).toMatchObject({ runId: latest?.runId });
  expect((await getReport(db, latest!.runId))?.checks).toMatchObject([
    { step: "Open home", result: "passed", attempts: 1 },
  ]);
  const [run] = await db.select().from(schema.runs);
  expect(run?.githubRunId).toBe("1001");
  const [project] = await db.select().from(schema.projects);
  expect(project?.verifiedAt).toBeInstanceOf(Date);
});

it("stores the same GitHub run only once", async () => {
  const first = await send(makeReport());
  const second = await send(makeReport());
  expect(second).toMatchObject({ status: 200, body: { stored: false } });
  expect("runId" in first.body && "runId" in second.body && first.body.runId === second.body.runId).toBe(true);
  expect(await db.$count(schema.runs)).toBe(1);
  expect(await db.$count(schema.checks)).toBe(1);
});

it.each<[string, number, TokenOptions | null]>([
  ["no token", 401, null],
  ["a stranger's signature", 401, { get key() { return strangerKey; } }],
  ["the wrong issuer", 401, { issuer: "https://evil.example" }],
  ["the wrong audience", 401, { audience: "https://github.com/someone" }],
  ["an expired token", 401, { issuedAt: Math.floor(Date.now() / 1000) - 600 }],
  ["a token that lives too long", 401, { issuedAt: Math.floor(Date.now() / 1000) - 3600, lifetime: 86_400 }],
  ["missing claims", 401, { claims: { run_id: undefined } }],
  ["an unknown repository", 403, { claims: { repository_id: "43" } }],
  ["another branch", 403, { claims: { ref: "refs/heads/feature" } }],
  ["a pull request", 403, { claims: { ref: "refs/pull/1/merge", event_name: "pull_request" } }],
  ["another trigger", 403, { claims: { event_name: "push" } }],
])("refuses %s", async (_, status, options) => {
  expect((await send(makeReport(), options)).status).toBe(status);
  expect(await db.$count(schema.runs)).toBe(0);
});

it("refuses an unsigned token", async () => {
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const now = Math.floor(Date.now() / 1000);
  const token = `${encode({ alg: "none" })}.${encode({ ...goodClaims, iss: GITHUB_ISSUER, aud: siteConfig.url, iat: now, exp: now + 300 })}.`;
  const request = new Request("https://test.example", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
  expect((await receiveReport(request, { db: () => db, keys })).status).toBe(401);
});

it("refuses reports that are too large, malformed or old", async () => {
  expect((await send("x".repeat(MAX_REPORT_BYTES + 1))).status).toBe(413);
  expect((await send("not json")).status).toBe(400);
  expect((await send({ ...makeReport(), extra: 1 })).status).toBe(400);
  const old = { startedAt: "2020-01-01T00:00:00Z", finishedAt: "2020-01-01T00:01:00Z" };
  expect((await send({ ...makeReport(), ...old })).status).toBe(400);
  expect(await db.$count(schema.runs)).toBe(0);
});

it("removes secrets before storing", async () => {
  await send(makeReport("Login failed for ana@example.com with token=abc123"));
  const stored = JSON.stringify(await db.select().from(schema.checks));
  expect(stored).toContain("Login failed for");
  expect(stored).not.toContain("ana@example.com");
  expect(stored).not.toContain("abc123");
});

it("does not count the sample as the latest real report", async () => {
  await seedSampleReport(db);
  expect(await getLatestPublicRun(db)).toBeNull();
});

it("turns the same fault in two signed reports into one private story", async () => {
  const attempt = {
    passed: false,
    durationMs: 900,
    status: 200,
    error: "POST https://site.example/api/notes returned status 500.",
    consoleErrors: [],
    failedRequests: [{ method: "POST", url: "https://site.example/api/notes", reason: "status 500" }],
  };
  const broken = () => ({
    ...makeReport(),
    checks: [{ step: "Save a note", result: "failed", durationMs: 900, attempts: [attempt, attempt, attempt] }],
  });
  for (const run_id of ["2001", "2002"]) {
    expect((await send(broken(), { claims: { run_id } })).status).toBe(201);
  }
  expect(await db.$count(schema.runs)).toBe(2);
  expect(await db.$count(schema.problems)).toBe(1);
  expect(await db.select().from(schema.stories)).toMatchObject([
    { headline: "“Save a note” stopped with a server error", publishedAt: null },
  ]);
});

describe("a report with a fix", () => {
  const withFix = (change: object = {}) => {
    const report = makeReport("expect(locator).toBeVisible() failed");
    const [check] = report.checks;
    const attempt = { ...check!.attempts[0]!, passed: false };
    return {
      ...report,
      checks: [{ ...check!, result: "failed", attempts: [attempt] }],
      fixes: [
        {
          step: "Open home",
          attempts: 2,
          outcome: "pull_request",
          prUrl: "https://github.com/owner/site/pull/7",
          proof: {
            testFailedBefore: true,
            testPassedAfter: true,
            existingTestsPass: true,
            filesChanged: 2,
            linesChanged: 12,
          },
          summary: "Fixed after 2 attempts.",
          diff: "- old\n+ new",
          tokens: 900,
          ...change,
        },
      ],
    };
  };

  it("is stored with its proof, and the problem waits for review", async () => {
    expect(await send(withFix())).toMatchObject({ status: 201 });
    expect(await db.select().from(schema.fixes)).toMatchObject([{ attempts: 2, outcome: "pull_request", tokens: 900 }]);
    expect(await db.select().from(schema.problems)).toMatchObject([{ status: "fix_proposed" }]);
  });

  it("leaves the problem open when the fix is only a suggestion", async () => {
    expect(await send(withFix({ outcome: "suggestion", prUrl: null }))).toMatchObject({ status: 201 });
    expect(await db.select().from(schema.problems)).toMatchObject([{ status: "open" }]);
  });

  it.each([
    ["a link to another repository", { prUrl: "https://github.com/owner/other/pull/7" }],
    ["a link that is not a pull request", { prUrl: "https://evil.example/pull/7" }],
    ["a pull request without a link", { prUrl: null }],
    ["a step that did not fail", { step: "Save" }],
  ])("is refused with %s", async (_, change) => {
    expect(await send(withFix(change))).toMatchObject({ status: 400 });
    expect(await db.$count(schema.runs)).toBe(0);
  });
});

describe("a workflow that names its project", () => {
  const connect = async (repoName: string) => {
    const [row] = await db
      .insert(schema.projects)
      .values({ name: "New", url: "https://new.example", level: 3, repoName })
      .returning({ id: schema.projects.id });
    return row!.id;
  };
  const from = (repository: string, repository_id: string, run_id: string) => ({ claims: { repository, repository_id, run_id } });

  it("connects with the first report from the repository its owner typed", async () => {
    const id = await connect("asha/shop");
    expect((await send(makeReport(), from("Asha/Shop", "77", "1"), id)).status).toBe(201);
    // From now on the numeric ID counts, even if somebody else takes the name.
    expect((await send(makeReport(), from("asha/shop", "99", "2"), id)).status).toBe(403);
    expect((await send(makeReport(), from("asha/renamed", "77", "3"), id)).status).toBe(201);
  });

  it("cannot reach a project of another repository", async () => {
    const id = await connect("asha/shop");
    expect((await send(makeReport(), from("ben/other", "88", "1"), id)).status).toBe(403);
    expect((await send(makeReport(), from("ben/other", "88", "2"), "not-an-id")).status).toBe(403);
    expect(await db.$count(schema.runs)).toBe(0);
  });
});
