import { expect, test } from "@playwright/test";
import { SAMPLE_FIRST_RUN_ID, SAMPLE_PROJECT_ID, SAMPLE_STORY_ID } from "../../lib/reports/sample-report";
import { SAMPLE_RUN_ID } from "../../lib/site-config";

const headline = "The Save button stopped working";
const unknown = "11111111-1111-4111-8111-111111111111";

test("both nights of the sample lead to the same story", async ({ page }) => {
  for (const runId of [SAMPLE_FIRST_RUN_ID, SAMPLE_RUN_ID]) {
    await page.goto(`/reports/${runId}`);
    await expect(page.getByRole("heading", { level: 1, name: headline })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Decisions needed" })).toBeVisible();
    await expect(page.getByRole("link", { name: headline })).toHaveAttribute("href", `/stories/${SAMPLE_STORY_ID}`);
  }
});

test("the story page shows its history and links to each night", async ({ page }) => {
  await page.goto(`/stories/${SAMPLE_STORY_ID}`);
  await expect(page.getByRole("heading", { level: 1, name: headline })).toBeVisible();
  await expect(page.getByText("Sample: all details are invented")).toBeVisible();
  await expect(page.getByText("2 checks")).toBeVisible();
  await page.getByRole("link", { name: "Report for 30 December 2026" }).click();
  await expect(page).toHaveURL(new RegExp(SAMPLE_FIRST_RUN_ID));
});

test("the project page lists problems, speed and checks", async ({ page }) => {
  await page.goto(`/projects/${SAMPLE_PROJECT_ID}`);
  await expect(page.getByRole("heading", { level: 1, name: "Demo Notes" })).toBeVisible();
  await expect(page.getByRole("link", { name: headline })).toBeVisible();
  await expect(page.getByText("No passed check yet.")).toBeVisible();
  await page.getByText("Show as a table").click();
  await expect(page.getByRole("cell", { name: "610 ms" })).toBeVisible();
  await expect(page.getByText("No check for two nights.")).toHaveCount(0);
});

test("the new pages fit a 360 px phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of [`/stories/${SAMPLE_STORY_ID}`, `/projects/${SAMPLE_PROJECT_ID}`]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  }
});

test("a printed report is light and includes the story text", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(`/reports/${SAMPLE_RUN_ID}`);
  const text = page.locator('[data-layer="base"]').getByText(/Saving a note failed/);
  await expect(text).toBeHidden();
  await page.emulateMedia({ media: "print", colorScheme: "dark" });
  await expect(text).toBeVisible();
  await expect(page.locator("body")).toHaveCSS("background-color", "rgb(255, 255, 255)");
  await expect(page.getByRole("button", { name: /Switch to/ })).toBeHidden();
});

test("unknown stories and projects are not found", async ({ page }) => {
  await page.goto(`/stories/${unknown}`);
  await expect(page.getByRole("heading", { name: "Story not found" })).toBeVisible();
  await page.goto(`/projects/${unknown}`);
  await expect(page.getByRole("heading", { name: "Project not found" })).toBeVisible();
});

test("search engines get a sitemap without samples", async ({ request }) => {
  const sitemap = await (await request.get("/sitemap.xml")).text();
  expect(sitemap).toContain("<urlset");
  expect(sitemap).not.toContain(SAMPLE_RUN_ID);
  expect(await (await request.get("/robots.txt")).text()).toContain("/sitemap.xml");
});
