import { expect, test } from "@playwright/test";

test("a new visitor understands the site and can start a quick check", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Your sites, checked while you sleep.");
  for (const name of ["One night, replayed", "Three levels", "Measured results", "Latest real report"]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  await expect(page.getByText("A link alone is not enough.")).toBeVisible();
  await page.getByRole("button", { name: /replay/i }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  // A private address is refused before anything is sent, so this uses no real site.
  await page.getByLabel("Website address").fill("http://127.0.0.1");
  await page.getByLabel("Website address").press("Enter");
  await expect(page.getByText("This address is not on the public internet, so it cannot be checked.")).toBeVisible();
});

test("How we measure shows results, limits and what the AI service gets", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await page.goto("/");
  await page.getByRole("contentinfo").getByRole("link", { name: "How we measure" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "How we measure" })).toBeVisible();
  await expect(page.getByText(/^\d+ of 20$/).first()).toBeVisible();
  for (const name of ["Known limits", "What is sent to the AI service"]) {
    await expect(page.getByRole("heading", { level: 2, name })).toBeVisible();
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
});
