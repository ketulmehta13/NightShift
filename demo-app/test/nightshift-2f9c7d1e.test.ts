import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { createApp } from "../src/app.ts";
import { createSession } from "../src/session.ts";

const app = createApp();
let url: string;

before(async () => {
  await new Promise<void>((resolve) => app.listen(0, "127.0.0.1", resolve));
  url = `http://127.0.0.1:${(app.address() as AddressInfo).port}`;
});
after(() => app.close());

test("saving a note succeeds when tags are omitted", async () => {
  const response = await fetch(`${url}/api/notes`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-session": createSession(),
    },
    body: JSON.stringify({ text: "Buy milk" }),
  });

  assert.equal(response.status, 201, "NIGHTSHIFT_EXPECTED saving a note to return status 201");
  const note = (await response.json()) as { text?: string };
  assert.equal(note.text, "Buy milk", "NIGHTSHIFT_EXPECTED the saved note to have the submitted text");

  const listResponse = await fetch(`${url}/api/notes`);
  assert.equal(listResponse.status, 200, "NIGHTSHIFT_EXPECTED the notes list to load");
  const notes = (await listResponse.json()) as Array<{ text?: string }>;
  assert.ok(
    Array.isArray(notes) && notes.some((item) => item.text === "Buy milk"),
    "NIGHTSHIFT_EXPECTED the saved note to appear in the notes list",
  );
});
