import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { describeResult } from "@/components/quick-check/quick-check-report";
import * as schema from "@/lib/db/schema";
import { isPublicAddress } from "@/lib/quick-check/addresses";
import { DAILY_LIMITS } from "@/lib/quick-check/daily-limits";
import { inspectPage } from "@/lib/quick-check/inspect-page";
import { countCheck } from "@/lib/quick-check/limits";
import { parseAddress, runQuickCheck } from "@/lib/quick-check/run-quick-check";
import { publicNetwork, safeFetch, type Network } from "@/lib/quick-check/safe-fetch";

describe("address rules", () => {
  it.each([
    "127.0.0.1", "127.9.9.9", "0.0.0.0", "10.1.2.3", "172.16.0.1", "172.31.255.255", "192.168.1.1", "169.254.169.254",
    "100.64.0.1", "168.63.129.16", "198.18.0.1", "224.0.0.1", "255.255.255.255", "::1", "::", "fe80::1", "fc00::1",
    "fd00:ec2::254", "::ffff:127.0.0.1", "::ffff:8.8.8.8", "64:ff9b::7f00:1", "2002:7f00:1::", "2001:db8::1", "ff02::1",
    "not-an-address",
  ])("blocks %s", (address) => expect(isPublicAddress(address)).toBe(false));

  it.each(["8.8.8.8", "172.32.0.1", "100.128.0.1", "1.1.1.1", "2606:4700:4700::1111"])("allows %s", (address) =>
    expect(isPublicAddress(address)).toBe(true),
  );
});

describe("the public network", () => {
  const signal = () => AbortSignal.timeout(3000);
  // Every one of these is another way to write a private address.
  it.each([
    "http://127.0.0.1/", "http://2130706433/", "http://0x7f.1/", "http://017700000001/", "http://127.1/", "http://[::1]/",
    "http://[::ffff:127.0.0.1]/", "http://169.254.169.254/latest/meta-data/", "http://10.0.0.5/", "http://localhost/",
  ])("refuses %s", async (url) => {
    await expect(safeFetch(new URL(url), { maxBytes: 10, signal: signal() })).rejects.toMatchObject({ reason: "private" });
  });

  it.each(["ftp://example.com/", "file:///etc/passwd", "http://example.com:22/", "http://user:pass@example.com/"])(
    "refuses %s",
    async (url) => {
      await expect(safeFetch(new URL(url), { maxBytes: 10, signal: signal() })).rejects.toMatchObject({ reason: "address" });
    },
  );

  it("refuses a name with one private address among public ones", async () => {
    const network: Network = { ...publicNetwork, resolve: async () => ["93.184.215.14", "10.0.0.1"] };
    const promise = safeFetch(new URL("http://mixed.example/"), { maxBytes: 10, signal: signal(), network });
    await expect(promise).rejects.toMatchObject({ reason: "private" });
  });
});

describe("against a test server", () => {
  let server: Server;
  let base: string;
  let lookups: string[] = [];
  const requests: string[] = [];
  const page = `<html lang="en"><title>T</title>
    <a href="/ok">a</a> <a href="/ok#again">b</a> <a href="/gone">c</a> <a href="/broken">d</a> <a href="/members">e</a>
    <a href="/logout">f</a> <a href="https://elsewhere.example/">g</a> <a href="mailto:a@b.example">h</a> <a href="/to-private">i</a>
    <input name="q"><label>Name <input></label></html>`;

  /** Names ending in .test reach this server. Everything else follows the real rules. */
  const network: Network = {
    resolve: async (host) => {
      lookups.push(host);
      return host.endsWith(".test") ? ["127.0.0.1"] : publicNetwork.resolve(host);
    },
    isAllowed: (address) => address === "127.0.0.1" || isPublicAddress(address),
    isPortAllowed: () => true,
  };

  beforeAll(async () => {
    server = createServer((request, response) => {
      requests.push(`${request.method} ${request.url}`);
      const go = (location: string) => response.writeHead(302, { location }).end();
      const html = (status: number, body = "") => response.writeHead(status, { "content-type": "text/html" }).end(body);
      const port = (server.address() as AddressInfo).port;
      if (request.url === "/") return html(200, page);
      if (request.url === "/ok") return html(request.method === "HEAD" ? 405 : 200);
      if (request.url === "/broken") return html(500);
      if (request.url === "/members") return html(401);
      if (request.url === "/to-private") return go("http://169.254.169.254/latest/meta-data/");
      if (request.url === "/to-number") return go("http://[::1]/");
      if (request.url === "/to-other-port") return go(`http://second.test:${port}/`);
      if (request.url === "/loop") return go("/loop");
      if (request.url === "/slow") return void setTimeout(() => html(200), 5000).unref();
      if (request.url === "/huge") return void response.writeHead(200).end(Buffer.alloc(3_000_000, "a"));
      return html(404);
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://site.test:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });
  const get = (path: string, ms = 3000, maxBytes = 1000) =>
    safeFetch(new URL(base + path), { maxBytes, signal: AbortSignal.timeout(ms), network });

  it.each(["/to-private", "/to-number"])("refuses a redirect to a private address: %s", async (path) => {
    await expect(get(path)).rejects.toMatchObject({ reason: "private" });
  });

  it("looks up and checks the address again for every redirect", async () => {
    lookups = [];
    expect((await get("/to-other-port", 3000, 10_000)).redirects).toBe(1);
    expect(lookups).toEqual(["site.test", "second.test"]);
  });

  it("limits redirects, time and size", async () => {
    await expect(get("/loop")).rejects.toMatchObject({ reason: "redirects" });
    await expect(get("/slow", 200)).rejects.toMatchObject({ reason: "timeout" });
    const huge = await get("/huge");
    expect(huge.isCutShort).toBe(true);
    expect(huge.body!.length).toBeLessThan(200_000);
  });

  it("finds broken links and missing labels, and leaves risky and foreign links alone", async () => {
    requests.length = 0;
    const result = await runQuickCheck(new URL(base), network);
    expect(result).toMatchObject({
      status: 200,
      page: { hasTitle: true, hasLanguage: true, fieldsWithoutLabel: 1 },
      // The link that leads to a private address is skipped, not followed.
      links: { found: 5, checked: 4, broken: [{ path: "/gone", status: 404 }, { path: "/broken", status: 500 }] },
    });
    expect(requests.some((request) => request.includes("logout"))).toBe(false);
    expect(requests.every((request) => /^(GET|HEAD) /.test(request))).toBe(true);
    const titles = describeResult(result).filter((fact) => fact.kind === "problem").map((fact) => fact.title);
    expect(titles).toEqual(["The connection is not encrypted", "2 broken links", "Some labels are missing"]);
  });
});

it("reads labels the way a screen reader does", () => {
  const facts = (html: string) => inspectPage(html, new URL("https://site.example/"));
  expect(facts(`<label for="a">A</label><input id="a"><input aria-label="B"><input type="hidden"><textarea></textarea>`).fieldsWithoutLabel).toBe(1);
  expect(facts(`<img src="a"><img src="b" alt=""><img src="c" alt="C">`).imagesWithoutText).toBe(1);
  expect(facts(`<button></button><button>Go</button><button><img alt="Go"></button><button aria-label="Go"></button>`).buttonsWithoutName).toBe(1);
  expect(facts("<p>x</p>")).toMatchObject({ hasTitle: false, hasLanguage: false, links: [] });
});

it("accepts what people type", () => {
  expect(parseAddress(" example.com/a ").href).toBe("https://example.com/a");
  expect(parseAddress("http://example.com").protocol).toBe("http:");
  for (const bad of ["", "ftp://example.com", "javascript://x", "http://"]) expect(() => parseAddress(bad)).toThrow();
});

it("limits checks per visitor and per site, and starts again the next day", async () => {
  const db = drizzle({ client: new PGlite(), schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  const now = new Date("2027-01-02T10:00:00Z");
  const use = (visitor: string, site: string, at = now) => countCheck(db, { visitor, site, secret: "s", now: at });

  for (let i = 0; i < DAILY_LIMITS.visitor; i++) expect(await use("1.2.3.4", `site${i}.example`)).toBeNull();
  expect(await use("1.2.3.4", "new.example")).toContain("your 10 checks");
  for (let i = 0; i < DAILY_LIMITS.site; i++) expect(await use(`visitor${i}`, "busy.example")).toBeNull();
  expect(await use("someone-else", "busy.example")).toContain("This site");
  expect(await use("1.2.3.4", "new.example", new Date("2027-01-03T00:00:01Z"))).toBeNull();

  const rows = await db.select().from(schema.dailyCounts);
  expect(JSON.stringify(rows)).not.toMatch(/1\.2\.3\.4|busy/);
  expect(rows.every((row) => row.day === "2027-01-03")).toBe(true);
}, 30_000);
