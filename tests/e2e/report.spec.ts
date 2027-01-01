import { expect, test, type Page } from "@playwright/test";
import { SAMPLE_RUN_ID } from "../../lib/site-config";

const reportPath = `/reports/${SAMPLE_RUN_ID}`;
const story = { name: /The Save button stopped working/ };

async function expectNoSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

test("home leads to the sample report without browser errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (message) => message.type() === "error" && errors.push(message.text()));
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("link", { name: "Read the sample report" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("The Save button stopped working");
  await expect(page.getByText("Sample: all details are invented").filter({ visible: true })).toBeVisible();
  await expect(page).toHaveTitle(/Sample report for Demo Notes/);
  expect(errors).toEqual([]);
});

test("the report is rendered on the server", async ({ request }) => {
  const html = await (await request.get(reportPath)).text();
  expect(html).toContain("The Save button stopped working");
  expect(html).not.toContain("POST /api/notes");
});

test("theme follows the system, then remembers the choice", async ({ page }) => {
  const background = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto(reportPath);
  expect(await background()).toBe("rgb(16, 19, 31)");
  await page.emulateMedia({ colorScheme: "light" });
  await expect.poll(background).toBe("rgb(238, 241, 248)");
  await page.getByRole("button", { name: "Switch to Night theme" }).click();
  await expect.poll(background).toBe("rgb(16, 19, 31)");
  await page.reload();
  expect(await background()).toBe("rgb(16, 19, 31)");
});

test("a story opens and closes by keyboard, and focus returns", async ({ page }) => {
  await page.goto(reportPath);
  const opener = page.getByRole("link", story);
  await opener.focus();
  await page.keyboard.press("Enter");
  const detail = page.getByRole("region", { name: /^Story:/ });
  await expect(detail).toBeFocused();
  await expect(page.locator('[data-layer="base"]')).toHaveAttribute("inert");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Back to the report" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(detail).toHaveCount(0);
  await expect(opener).toBeFocused();
});

test("the previous card stays partly visible behind the story", async ({ page }) => {
  await page.goto(reportPath);
  await page.getByRole("link", story).click();
  const detail = page.locator('[data-layer="detail"]');
  const base = page.locator('[data-layer="base"]');
  await expect
    .poll(async () => ((await detail.boundingBox())?.y ?? 0) - ((await base.boundingBox())?.y ?? 0))
    .toBeGreaterThan(40);
});

test("fits a 360 px phone, with a full-width story and a Back button", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  for (const path of ["/", reportPath]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expectNoSidewaysScroll(page);
  }
  await page.getByRole("link", story).click();
  await expect.poll(async () => (await page.locator('[data-layer="detail"]').boundingBox())?.width).toBe(360);
  await expect(page.locator('[data-layer="detail"]').getByText("Sample: all details are invented")).toBeVisible();
  await expectNoSidewaysScroll(page);
  await page.getByRole("button", { name: "Back to the report" }).click();
  await expect(page.getByRole("link", story)).toBeFocused();
});

test("reduced motion keeps the cards still", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(reportPath);
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    const sample = () => {
      const card = document.querySelector('[data-layer="detail"]');
      if (card) seen.push(getComputedStyle(card).transform);
      requestAnimationFrame(sample);
    };
    sample();
  });
  await page.getByRole("link", story).click();
  await expect(page.locator('[data-layer="detail"]')).toHaveCSS("opacity", "1");
  const transforms = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(transforms.length).toBeGreaterThan(0);
  expect(new Set(transforms)).toEqual(new Set(["none"]));
});

test("unknown reports and pages explain themselves", async ({ page }) => {
  await page.goto("/reports/11111111-1111-4111-8111-111111111111");
  await expect(page.getByRole("heading", { name: "Report not found" })).toBeVisible();
  const response = await page.goto("/nothing-here");
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
