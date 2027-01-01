import { expect as baseExpect, type Page } from "@playwright/test";
import { defineConfig } from "./worker/check/config";

/** Checks Demo Notes, the small app in `demo-app`. Each step can run again and again. */
const expect = baseExpect.configure({ timeout: 2_500 });
const unique = (text: string) => `${text} ${Math.random().toString(36).slice(2, 8)}`;
const row = (page: Page, text: string) => page.getByRole("listitem").filter({ hasText: text });

async function openHome(page: Page) {
  await page.goto("/");
  await expect(page.getByText(/^\d+ notes?$/)).toBeVisible();
}
async function saveNote(page: Page, text: string) {
  await openHome(page);
  await page.getByLabel("New note").fill(text);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(row(page, text)).toBeVisible();
}
async function logIn(page: Page, email = "demo@notes.example") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("demo-password");
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("Signed in as demo@notes.example", { exact: true })).toBeVisible();
}
async function followLink(page: Page, name: string, from = "/") {
  await page.goto(from);
  await page.getByRole("link", { name, exact: true }).click();
  await expect(page.getByRole("heading", { level: 1, name, exact: true })).toBeVisible();
}

export default defineConfig({
  url: "http://127.0.0.1:4100",
  steps: [
    { name: "Open home", run: openHome },
    { name: "Save a note", run: (page) => saveNote(page, unique("Buy milk")) },
    {
      name: "Refuse an empty note",
      run: async (page) => {
        await openHome(page);
        await page.getByLabel("New note").fill("   ");
        await page.getByRole("button", { name: "Save" }).click();
        await expect(page.getByText("Write something first")).toBeVisible();
      },
    },
    {
      name: "Search for a note",
      run: async (page) => {
        await openHome(page);
        await page.getByLabel("Search").fill("call the dentist");
        await page.getByLabel("Search").press("Enter");
        await expect(row(page, "Call the dentist")).toBeVisible();
        await expect(page.getByText("1 note", { exact: true })).toBeVisible();
      },
    },
    {
      name: "Edit a note",
      run: async (page) => {
        const text = unique("Draft");
        await saveNote(page, text);
        page.once("dialog", (dialog) => void dialog.accept(`Final ${text}`));
        await row(page, text).getByRole("button", { name: "Edit" }).click();
        await expect(row(page, `Final ${text}`)).toBeVisible();
      },
    },
    {
      name: "Delete a note",
      run: async (page) => {
        const text = unique("Old");
        await saveNote(page, text);
        await row(page, text).getByRole("button", { name: "Delete" }).click();
        await expect(row(page, text)).toHaveCount(0);
      },
    },
    {
      name: "Pin a note",
      run: async (page) => {
        const first = unique("Important");
        await saveNote(page, first);
        await saveNote(page, unique("Later"));
        await row(page, first).getByRole("button", { name: "Pin", exact: true }).click();
        await expect(page.getByRole("listitem").first()).toContainText(first);
        await row(page, first).getByRole("button", { name: "Unpin" }).click();
      },
    },
    {
      name: "See older notes",
      run: async (page) => {
        await openHome(page);
        const newest = await page.getByRole("listitem").locator("span").allTextContents();
        baseExpect(newest).toHaveLength(10);
        await page.getByRole("button", { name: "Older notes" }).click();
        await expect(row(page, newest[0]!)).toHaveCount(0);
        const older = (await (await page.request.get("/api/notes?page=2")).json()) as { id: number }[];
        const all = (await (await page.request.get("/api/statistics")).json()) as { notes: number };
        baseExpect(older.length, "notes on the second page").toBe(Math.min(10, all.notes - 10));
      },
    },
    {
      name: "Show the tags",
      run: async (page) => {
        const response = await page.goto("/api/tags");
        baseExpect(((await response!.json()) as { travel: number }).travel, "notes tagged travel").toBe(2);
      },
    },
    {
      name: "Show statistics",
      run: async (page) => {
        const response = await page.goto("/api/statistics");
        const { notes, words } = (await response!.json()) as { notes: number; words: number };
        baseExpect(typeof words, "the number of words").toBe("number");
        baseExpect(words, "the number of words").toBeGreaterThan(notes);
      },
    },
    {
      name: "Export the notes",
      run: async (page) => {
        await page.goto("/");
        const csv = await (await page.request.get("/api/export")).text();
        baseExpect(csv, "the exported file").toContain('"Clean the coffee machine, slowly"');
      },
    },
    {
      name: "See how many characters are left",
      run: async (page) => {
        await openHome(page);
        await page.getByLabel("New note").fill("Hello");
        await expect(page.getByText("115 characters left", { exact: true })).toBeVisible();
      },
    },
    {
      name: "Filter by tag",
      run: async (page) => {
        await page.goto("/");
        await page.getByRole("button", { name: "Older notes" }).click();
        await page.getByLabel("Search").fill("the");
        await page.getByLabel("Search").press("Enter");
        await page.getByLabel("Tag").fill("#travel");
        await expect(row(page, "Renew the passport")).toBeVisible();
        await expect(row(page, "Call the dentist")).toHaveCount(0);
        await page.getByLabel("Tag").fill("nothing-has-this");
        await expect(page.getByText("No note has this tag")).toBeVisible();
      },
    },
    {
      name: "Sort the notes",
      run: async (page) => {
        await openHome(page);
        await page.getByLabel("Search").fill("li");
        await page.getByLabel("Search").press("Enter");
        await expect(row(page, "Fix the bicycle light")).toBeVisible();
        await page.getByRole("button", { name: "Sort by text" }).click();
        await expect(page.getByRole("listitem").first()).toContainText("apply for a library card");
      },
    },
    {
      name: "See the age of a note",
      run: async (page) => {
        await openHome(page);
        await page.getByLabel("Search").fill("dentist");
        await page.getByLabel("Search").press("Enter");
        await expect(row(page, "Call the dentist")).toContainText("yesterday");
      },
    },
    {
      name: "Read a long note",
      run: async (page) => {
        const start = unique("A long note about the garden");
        await openHome(page);
        await page.getByLabel("New note").fill(`${start} with many more words after it`);
        await page.getByRole("button", { name: "Save" }).click();
        await expect(row(page, `${`${start} with many more words`.slice(0, 39).trimEnd()}…`)).toBeVisible();
      },
    },
    {
      name: "Jump to the search",
      run: async (page) => {
        await openHome(page);
        await page.keyboard.press("/");
        await expect(page.getByLabel("Search")).toBeFocused();
      },
    },
    { name: "Log in", run: (page) => logIn(page) },
    { name: "Log in with a capital letter", run: (page) => logIn(page, "Demo@Notes.example") },
    {
      name: "Open the account with other cookies",
      run: async (page) => {
        await page.goto("/login");
        await page.context().addCookies([{ name: "theme", value: "dark", url: page.url() }]);
        await logIn(page);
      },
    },
    {
      name: "Log out",
      run: async (page) => {
        await logIn(page);
        const [cookie] = (await page.context().cookies()).filter((item) => item.name === "session");
        await page.getByRole("button", { name: "Log out" }).click();
        await expect(page.getByRole("heading", { name: "Log in" })).toBeVisible();
        // A copied session must stop working too.
        const response = await page.request.get("/account", { headers: { cookie: `session=${cookie!.value}` } });
        baseExpect(response.status(), "the account page after logging out").toBe(401);
      },
    },
    { name: "Open help", run: (page) => followLink(page, "Help") },
    { name: "Open the shortcuts", run: (page) => followLink(page, "Keyboard shortcuts", "/help") },
    { name: "Open about", run: (page) => followLink(page, "About") },
    { name: "Open privacy", run: (page) => followLink(page, "Privacy") },
  ],
  fix: {
    directory: "demo-app",
    install: "npm ci --no-audit --no-fund",
    start: "npm start",
    url: "http://127.0.0.1:4100",
    test: "npm test",
    testOne: "node --test {file}",
    testPath: "test/nightshift-{id}.test.ts",
    typecheck: "npm run typecheck",
  },
});
