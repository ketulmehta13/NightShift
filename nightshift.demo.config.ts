import { expect } from "@playwright/test";
import { defineConfig } from "./worker/check/config";

/** Checks Demo Notes, the small app in `demo-app`, which the workflow starts itself. */
export default defineConfig({
  url: "http://127.0.0.1:4100",
  steps: [
    {
      name: "Open home",
      run: async (page) => {
        await page.goto("/");
        await expect(page.getByRole("heading", { name: "Demo Notes" })).toBeVisible();
      },
    },
    {
      name: "Save a note",
      run: async (page) => {
        await page.goto("/");
        await page.getByLabel("New note").fill("Buy milk");
        await page.getByRole("button", { name: "Save" }).click();
        await expect(page.getByRole("listitem").filter({ hasText: "Buy milk" })).toBeVisible({ timeout: 5_000 });
      },
    },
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
