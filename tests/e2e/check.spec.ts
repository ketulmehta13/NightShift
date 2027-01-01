import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test } from "@playwright/test";
import { incomingReportSchema } from "../../lib/schemas/incoming-report";
import type { Step } from "../../worker/check/config";
import { runChecks } from "../../worker/check/run-checks";

// A tiny site with one fault of each kind.
let server: Server;
let url: string;
let flakyVisits = 0;

test.beforeAll(async () => {
  server = createServer((request, response) => {
    const send = (status: number, body: string) =>
      response.writeHead(status, { "content-type": "text/html" }).end(`<link rel="icon" href="data:,">${body}`);
    if (request.url === "/") return send(200, "<h1>Notes</h1>");
    if (request.url === "/save") return send(200, `<h1>Save</h1><script>fetch("/api/notes?token=abc", { method: "POST" })</script>`);
    if (request.url?.startsWith("/api/notes")) return send(500, "");
    if (request.url === "/flaky") return ++flakyVisits === 1 ? send(503, "busy") : send(200, "ok");
    return send(404, "missing");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
test.afterAll(() => new Promise((resolve) => server.close(resolve)));

const open = (name: string, path: string): Step => ({
  name,
  run: async (page) => {
    await page.goto(path);
    await page.waitForLoadState("networkidle");
  },
});

test("the night check tells working, broken and unstable steps apart", async ({ browser }, testInfo) => {
  const checks = await runChecks(
    browser,
    {
      url,
      steps: [
        open("Open home", "/"),
        open("Save a note", "/save"),
        open("Flaky page", "/flaky"),
        open("Missing page", "/gone"),
        { name: "Throws", run: async () => { throw new Error("The list is empty"); } },
      ],
    },
    testInfo.outputPath("screenshots"),
  );

  expect(checks.map((check) => [check.step, check.result, check.attempts.length])).toEqual([
    ["Open home", "passed", 3],
    ["Save a note", "failed", 3],
    ["Flaky page", "unstable", 3],
    ["Missing page", "failed", 3],
    ["Throws", "failed", 3],
  ]);
  expect(checks[1]?.attempts[0]?.error).toContain("returned status 500");
  expect(checks[1]?.attempts[0]?.failedRequests[0]).toMatchObject({ method: "POST", reason: "status 500" });
  expect(JSON.stringify(checks)).not.toContain("token=abc");
  expect(JSON.stringify(checks)).not.toContain("127.0.0.1");

  // The API accepts exactly what the check produces.
  const now = new Date().toISOString();
  expect(
    incomingReportSchema.safeParse({ version: 1, status: "completed", startedAt: now, finishedAt: now, checks }).error,
  ).toBeUndefined();
});

test("the report API refuses unsigned reports", async ({ request }) => {
  expect((await request.post("/api/reports", { data: {} })).status()).toBe(401);
  const forged = await request.post("/api/reports", { data: {}, headers: { Authorization: "Bearer a.b.c" } });
  expect(forged.status()).toBe(401);
});
