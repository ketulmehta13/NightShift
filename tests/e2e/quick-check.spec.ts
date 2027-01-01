import { expect, test } from "@playwright/test";

const result = {
  address: "https://shop.example/", status: 200, responseMs: 240, redirects: 1, isHttps: true,
  page: { hasTitle: true, hasLanguage: true, fieldsWithoutLabel: 2, imagesWithoutText: 0, buttonsWithoutName: 0, isCutShort: false },
  links: { found: 9, checked: 9, broken: [{ path: "/old-page", status: 404 }] },
};

test("a visitor sees the result, by keyboard and on a 360 px phone", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 740 });
  await page.route("**/api/quick-check", async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 400));
    await route.fulfill({ json: result });
  });
  await page.goto("/check");
  const field = page.getByLabel("Website address");
  await field.fill("shop.example");
  await field.press("Enter");
  await expect(page.getByText("Reading the page and its links.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "2 things to look at" })).toBeVisible();
  await expect(page.getByText("/old-page (404)")).toBeVisible();
  await expect(page.getByText(/fixing it needs access to the site’s code/)).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("the real API refuses private addresses in plain words", async ({ page }) => {
  await page.goto("/check");
  await page.getByLabel("Website address").fill("http://169.254.169.254/latest/meta-data/");
  await page.getByRole("button", { name: "Check this site" }).click();
  await expect(page.getByText("This address is not on the public internet, so it cannot be checked.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Check this site" })).toBeEnabled();
});

test("the API accepts only JSON", async ({ request }) => {
  expect((await request.post("/api/quick-check", { form: { url: "example.com" } })).status()).toBe(415);
  expect((await request.post("/api/quick-check", { data: { url: 5 } })).status()).toBe(400);
});
