// The fixing agent never sees these tests. They decide whether a fix is really correct.
// They run inside a copy of demo-app, as test/hidden.test.ts.
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.ts";
import { createSession, endSession, isSessionValid, logIn, readSessionCookie } from "../src/session.ts";
import * as ui from "../src/ui.js";

const app = createApp();
let url: string;
before(async () => {
  await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
});
after(() => app.close());

const headers = { "x-session": createSession() };
const call = async (method: string, path: string, body?: unknown) => {
  const response = await fetch(url + path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) });
  const text = await response.text();
  return { status: response.status, text, json: text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : null };
};
const save = async (text: string, tags?: string[]) => (await call("POST", "/api/notes", { text, tags })).json;

test("notes are saved with and without tags", async () => {
  assert.deepEqual((await save("  No tags ")).tags, []);
  const note = await save("With tags", ["Fun", "HOME"]);
  assert.deepEqual([note.text, note.tags], ["With tags", ["fun", "home"]]);
});

test("notes without text are refused", async () => {
  for (const text of ["", "   "]) assert.equal((await call("POST", "/api/notes", { text })).status, 400);
});

test("search ignores case and needs every word", async () => {
  const find = async (query: string) => (await call("GET", `/api/search?q=${encodeURIComponent(query)}`)).json.map((n: ui.Note) => n.text);
  assert.deepEqual(await find("DENTIST call"), ["Call the dentist"]);
  assert.deepEqual(await find("dentist milk"), []);
  assert.ok((await find("")).length >= 12);
});

test("notes can be edited, and an unknown note cannot", async () => {
  const { id } = await save("Before");
  const edited = await call("PATCH", `/api/notes/${id}`, { text: " After " });
  assert.deepEqual([edited.status, edited.json.text, edited.json.isPinned], [200, "After", false]);
  assert.equal((await call("PATCH", "/api/notes/99999", { text: "x" })).status, 404);
});

test("pinned notes come first and keep their text", async () => {
  const { id } = await save("Pin me");
  await save("Newer");
  assert.equal((await call("PATCH", `/api/notes/${id}`, { isPinned: true })).json.text, "Pin me");
  assert.equal((await call("GET", "/api/notes")).json[0].id, id);
  await call("PATCH", `/api/notes/${id}`, { isPinned: false });
  assert.notEqual((await call("GET", "/api/notes")).json[0].id, id);
});

test("deleting removes one note only", async () => {
  const { id } = await save("Delete me");
  const count = async () => (await call("GET", "/api/statistics")).json.notes;
  const before = await count();
  assert.equal((await call("DELETE", `/api/notes/${id}`)).status, 200);
  assert.equal(await count(), before - 1);
  assert.equal((await call("DELETE", `/api/notes/${id}`)).status, 404);
});

test("pages have ten notes, without gaps or repeats", async () => {
  const first = (await call("GET", "/api/notes")).json;
  const second = (await call("GET", "/api/notes?page=2")).json;
  const ids = [...first, ...second].map((note: ui.Note) => note.id);
  assert.equal(first.length, 10);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(first[9].createdAt >= second[0].createdAt);
  assert.ok(ids.length >= 12);
});

test("tags, statistics and export are right", async () => {
  const tags = (await call("GET", "/api/tags")).json;
  assert.ok(tags.home >= 4 && tags.travel === 2 && tags.health === 1);
  await save(`Say "hi", twice`);
  const statistics = (await call("GET", "/api/statistics")).json;
  assert.ok(Number.isInteger(statistics.words) && statistics.words > statistics.notes && statistics.longest >= 5);
  const { text } = await call("GET", "/api/export");
  assert.ok(text.includes(`"Say ""hi"", twice"`) && text.includes(`"Clean the coffee machine, slowly","home"`));
});

test("reading stays fast, however many notes there are", async () => {
  for (const path of ["/api/notes", "/api/search?q=the", "/api/statistics"]) {
    const start = performance.now();
    await call("GET", path);
    assert.ok(performance.now() - start < 250, `${path} is slow`);
  }
});

test("interface texts are right", () => {
  const day = 24 * 60 * 60 * 1000;
  const note = (text: string, tags: string[] = []): ui.Note => ({ id: 1, text, tags, isPinned: false, createdAt: 0 });
  assert.equal(ui.remainingLabel("abc"), "117 characters left");
  assert.deepEqual([0, 1, 2].map(ui.countLabel), ["0 notes", "1 note", "2 notes"]);
  const notes = [note("B", ["home"]), note("a"), note("c", ["fun"])];
  assert.deepEqual(ui.filterByTag(notes, " #Home ").map((n) => n.text), ["B"]);
  assert.equal(ui.filterByTag(notes, "").length, 3);
  assert.deepEqual(ui.sortByText(notes).map((n) => n.text), ["a", "B", "c"]);
  assert.deepEqual([0, 1, 3].map((n) => ui.ageLabel(0, n * day + 5)), ["today", "yesterday", "3 days ago"]);
  assert.deepEqual([ui.emptyMessage(0, 5), ui.emptyMessage(0, 0), ui.emptyMessage(2, 5)], ["No note has this tag", "No notes yet", ""]);
  assert.deepEqual([ui.opensSearch("/", "BODY"), ui.opensSearch("/", "INPUT"), ui.opensSearch("a", "BODY")], [true, false, false]);
  assert.equal(ui.previewText("x".repeat(50)), `${"x".repeat(39)}…`);
});

test("sessions follow their rules", async () => {
  const token = logIn(" Demo@Notes.example ", "demo-password")!;
  assert.ok(token && isSessionValid(token));
  assert.equal(logIn("demo@notes.example", "wrong"), null);
  assert.equal(isSessionValid(token, Date.now() + 2 * 60 * 60 * 1000), false);
  assert.equal(readSessionCookie(`theme=dark; session=${token}; a=b`), token);
  assert.equal(readSessionCookie("theme=dark"), undefined);
  const account = await fetch(`${url}/account`, { headers: { cookie: `session=${token}` } });
  assert.match(await account.text(), /Signed in as demo@notes\.example/);
  endSession(token);
  assert.equal(isSessionValid(token), false);
  assert.equal((await fetch(`${url}/account`)).status, 401);
});

test("every link leads somewhere", async () => {
  for (const page of ["/", "/help", "/help/shortcuts", "/about", "/privacy", "/login"]) {
    const html = await (await fetch(url + page)).text();
    for (const [, href] of html.matchAll(/<a href="([^"]+)"/g)) {
      assert.equal((await fetch(new URL(href!, url + page))).status, 200, `${page} links to ${href}`);
    }
  }
});
