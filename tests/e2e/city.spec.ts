import { expect, test } from "@playwright/test";
import { SAMPLE_PROJECT_ID } from "../../lib/reports/sample-report";

// The live site has more buildings, so these tests look only at the sample.
const building = /^Demo Notes.*Fix ready to review/;

test.beforeEach(async ({ page }) => {
  await page.goto("/city");
  await expect(page.getByRole("heading", { level: 1, name: "The city" })).toBeVisible();
});

test("a building opens and closes by keyboard, and focus returns", async ({ page }) => {
  const button = page.getByRole("button", { name: building });
  // Reaches it with Tab alone, as a keyboard user would.
  await page.locator("body").press("Tab");
  for (let i = 0; i < 40 && !(await button.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press("Tab");
  }
  await expect(button).toBeFocused();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("region", { name: "Project: Demo Notes" });
  await expect(panel).toBeFocused();
  await expect(panel.getByText("Sample: all details are invented")).toBeVisible();
  await expect(panel.getByRole("link", { name: /The Save button stopped working/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect(button).toBeFocused();
});

test("the list has the same facts and links to the project", async ({ page }) => {
  await page.getByRole("button", { name: "List", exact: true }).press("Enter");
  const row = page.getByRole("listitem").filter({ hasText: "Demo Notes" });
  await expect(row).toContainText("1 of 2 steps passed");
  await expect(row).toContainText("Fix ready to review");
  await expect(row.getByRole("link", { name: "Demo Notes" })).toHaveAttribute("href", `/projects/${SAMPLE_PROJECT_ID}`);
});

test("the replay tells what happened, is not called live, and ends", async ({ page }) => {
  await expect(page.getByText(/^Replay of /)).toBeVisible();
  await expect(page.getByText(/^Live:/)).toHaveCount(0);
  await page.getByRole("button", { name: "Play the replay" }).click();
  await expect(page.getByText("Demo Notes: fix attempt 2 passed every test.")).toBeVisible({ timeout: 25_000 });
  await expect(page.getByRole("button", { name: "Play the replay" })).toBeVisible({ timeout: 25_000 });
});

test("fits a 360 px phone in both views, with large targets", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  const overflow = () =>
    page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(await overflow()).toBeLessThanOrEqual(0);
  for (const button of await page.getByRole("main").getByRole("button").all()) {
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  await page.getByRole("button", { name: building }).click();
  const panel = page.getByRole("region", { name: "Project: Demo Notes" });
  await expect(panel).toBeVisible();
  await expect.poll(async () => (await panel.boundingBox())!.width).toBe(360);
  await panel.getByRole("button", { name: "Back to the city" }).click();
  await page.getByRole("button", { name: "List", exact: true }).click();
  expect(await overflow()).toBeLessThanOrEqual(0);
});

test("reduced motion keeps the city still, and the replay only fades", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.reload();
  await page.getByRole("button", { name: "Play the replay" }).click();
  await expect(page.getByRole("button", { name: "Stop the replay" })).toBeVisible();
  const moving = await page.locator(".city").evaluate((city) =>
    city.getAnimations({ subtree: true }).filter((animation) => {
      const name = animation instanceof CSSTransition ? animation.transitionProperty : "animation";
      return name !== "opacity";
    }).length,
  );
  expect(moving).toBe(0);
  for (const part of await page.locator(".city-lamp, .city-scaffold").all()) {
    await expect(part).toHaveCSS("transform", "none");
  }
});

test("smoke stops while the city is off screen", async ({ page }) => {
  const smoke = page.locator(".city-smoke").first();
  await expect(smoke).toHaveCSS("animation-play-state", "running");
  await page.evaluate(() => {
    document.body.style.paddingBottom = "3000px";
    window.scrollTo(0, 3000);
  });
  await expect(smoke).toHaveCSS("animation-play-state", "paused");
});
