import { createHmac } from "node:crypto";
import { drizzle } from "drizzle-orm/pglite";
import * as schema from "@/lib/db/schema";
import { storeReport } from "@/lib/reports/store-report";

/** Settings and people that exist only in the in-memory test database. */
export const testAuth = {
  BETTER_AUTH_SECRET: "only-for-browser-tests-0123456789abcdef",
  BETTER_AUTH_URL: "http://localhost:3100",
  GITHUB_CLIENT_ID: "test-client",
  GITHUB_CLIENT_SECRET: "test-secret",
  CRON_SECRET: "only-for-browser-tests",
};
export const people = { asha: "session-of-asha", ben: "session-of-ben" };
export const ASHAS_PROJECT = "00000000-0000-4000-8000-0000000000a1";
export const PRIVATE_DETAIL = "POST /api/secret-orders";

/** The cookie Better Auth sets after a real login. */
export function sessionCookie(token: string) {
  const signature = createHmac("sha256", testAuth.BETTER_AUTH_SECRET).update(token).digest("base64");
  return { name: "better-auth.session_token", value: encodeURIComponent(`${token}.${signature}`), url: testAuth.BETTER_AUTH_URL };
}

export async function seedPeople(db: ReturnType<typeof drizzle<typeof schema>>) {
  for (const [name, token] of Object.entries(people)) {
    await db.insert(schema.users).values({ id: name, name, email: `${name}@people.example` });
    await db.insert(schema.sessions).values({ id: token, token, userId: name, expiresAt: new Date(Date.now() + 86_400_000) });
  }
  await db.insert(schema.projects).values({
    id: ASHAS_PROJECT, ownerId: "asha", name: "Asha's shop", url: "https://shop.example", level: 3,
    repoName: "asha/shop", repoId: "77", verifiedAt: new Date(),
  });
  const attempt = {
    passed: false, durationMs: 400, status: 200, error: `${PRIVATE_DETAIL} returned status 500.`, consoleErrors: [],
    failedRequests: [{ method: "POST", url: "https://shop.example/api/secret-orders", reason: "status 500" }],
  };
  const now = new Date().toISOString();
  await storeReport(db, {
    projectId: ASHAS_PROJECT,
    githubRunId: "77001",
    report: {
      version: 1, status: "completed", startedAt: now, finishedAt: now,
      checks: [{ step: "Place an order", result: "failed", durationMs: 400, attempts: [attempt, attempt, attempt] }],
    },
  });
}
