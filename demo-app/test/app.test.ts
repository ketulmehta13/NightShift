import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.ts";
import { createSession } from "../src/session.ts";
import { previewText } from "../src/ui.js";

const app = createApp();
let url: string;

before(async () => {
  await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
});
after(() => app.close());

test("the home page loads", async () => {
  const response = await fetch(url);
  assert.equal(response.status, 200);
  assert.match(await response.text(), /Demo Notes/);
});

test("the list of notes loads", async () => {
  const response = await fetch(`${url}/api/notes`);
  assert.equal(response.status, 200);
  assert.ok(Array.isArray(await response.json()));
});

test("a note with tags does not crash the app", async () => {
  const response = await fetch(`${url}/api/notes`, {
    method: "POST",
    headers: { "x-session": createSession() },
    body: JSON.stringify({ text: "Learn to juggle", tags: ["Fun"] }),
  });
  assert.notEqual(response.status, 500);
});

test("an unknown address returns 404", async () => {
  assert.equal((await fetch(`${url}/nothing`)).status, 404);
});

test("a short text is not cut", () => {
  assert.equal(previewText("Buy milk"), "Buy milk");
});
