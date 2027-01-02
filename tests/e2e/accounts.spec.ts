import { expect, test, type Browser } from "@playwright/test";
import { ASHAS_PROJECT, people, PRIVATE_DETAIL, sessionCookie } from "./accounts";

const isDeployed = Boolean(process.env.E2E_BASE_URL);

async function openAs(browser: Browser, person: keyof typeof people | null) {
  const context = await browser.newContext({ viewport: { width: 360, height: 800 } });
  if (person) await context.addCookies([sessionCookie(people[person])]);
  return context.newPage();
}

test("the Connect page explains the three levels and works without an account", async ({ page }) => {
  await page.goto("/connect");
  await expect(page.getByRole("heading", { level: 1, name: "Connect your site" })).toBeVisible();
  await expect(page.getByText("A link alone is not enough.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
});

test("pages that need an account send visitors to Connect", async ({ page }) => {
  for (const path of ["/account", `/projects/${ASHAS_PROJECT}/settings`]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/connect$/);
  }
});

test("the nightly address refuses strangers", async ({ request }) => {
  expect((await request.get("/api/cron/nightly")).status()).toBe(401);
});

test.describe("with two people", () => {
  test.skip(isDeployed, "The test people exist only in the test database.");

  test("a second person cannot see private reports, and the owner can", async ({ browser }) => {
    const owner = await openAs(browser, "asha");
    await owner.goto("/account");
    await owner.getByRole("link", { name: /Asha's shop/ }).click();
    await expect(owner.getByText("This project is private. Only you can see it.")).toBeVisible();
    const report = await owner.getByRole("link", { name: / UTC$/ }).getAttribute("href");
    const story = await owner.getByRole("link", { name: /Place an order/ }).getAttribute("href");
    await owner.goto(story!);
    await expect(owner.getByText("Private. Only you can see this.")).toBeVisible();
    await expect(owner.getByText(PRIVATE_DETAIL).first()).toBeVisible();

    for (const person of ["ben", null] as const) {
      const other = await openAs(browser, person);
      for (const path of [`/projects/${ASHAS_PROJECT}`, report!, story!]) {
        await other.goto(path);
        await expect(other.getByRole("heading", { name: /not found$/i })).toBeVisible();
        expect(await other.content()).not.toContain("secret-orders");
        expect(await other.content()).not.toContain("shop.example");
      }
      await other.goto("/city");
      await expect(other.getByText("Asha's shop")).toHaveCount(0);
    }
    const ben = await openAs(browser, "ben");
    await ben.goto("/account");
    await expect(ben.getByRole("heading", { name: "My sites" })).toBeVisible();
    await expect(ben.getByText("Asha's shop")).toHaveCount(0);
    await ben.goto(`/projects/${ASHAS_PROJECT}/settings`);
    await expect(ben.getByRole("heading", { name: /not found$/i })).toBeVisible();
  });

  test("a second person connects a repository and gets their own files", async ({ browser }) => {
    const page = await openAs(browser, "ben");
    await page.goto("/connect");
    await page.getByRole("radio", { name: /Test and fix/ }).check();
    await page.getByLabel("Name").fill("Ben's blog");
    await page.getByLabel("Live address").fill("blog.example");
    await page.getByLabel("GitHub repository", { exact: true }).fill("not a repository");
    await page.getByRole("button", { name: "Continue" }).click();
    await expect(page.getByText("Enter the repository as owner/name.")).toBeVisible();
    await page.getByLabel("GitHub repository", { exact: true }).fill("https://github.com/Ben/Blog");
    await page.getByRole("button", { name: "Continue" }).click();

    await expect(page.getByText("Waiting for the first report")).toBeVisible();
    const id = /projects\/([0-9a-f-]+)\/settings/.exec(page.url())![1]!;
    await expect(page.getByLabel("the workflow file", { exact: true })).toContainText(`project: ${id}`);
    await expect(page.getByText("Allow GitHub Actions to create and approve pull requests")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

    page.on("dialog", (dialog) => void dialog.accept());
    await page.getByRole("button", { name: "Delete this project" }).click();
    await expect(page).toHaveURL(/\/account$/);
    await expect(page.getByText("You have not connected a site yet.")).toBeVisible();
  });

  test("a nightly watch asks only for a link, and explains an address that cannot be opened", async ({ browser }) => {
    const page = await openAs(browser, "asha");
    await page.goto("/connect");
    await page.getByLabel("Live address").fill("http://127.0.0.1");
    await page.getByRole("button", { name: "Start watching" }).click();
    await expect(page.locator("#connect-error")).not.toBeEmpty();
    await page.goto("/account");
    await expect(page.getByRole("heading", { name: "My sites" })).toBeVisible();
    await expect(page.getByText("127.0.0.1")).toHaveCount(0);
  });

  test("signing in starts at GitHub and asks only for the name and email", async ({ request }) => {
    const response = await request.post("/api/auth/sign-in/social", {
      data: { provider: "github", callbackURL: "/account" },
      headers: { origin: "http://localhost:3100" },
    });
    const url = new URL(((await response.json()) as { url: string }).url);
    expect(url.origin + url.pathname).toBe("https://github.com/login/oauth/authorize");
    expect(url.searchParams.get("redirect_uri")).toBe("http://localhost:3100/api/auth/callback/github");
    expect(url.searchParams.get("scope")?.split(" ").sort()).toEqual(["read:user", "user:email"]);
  });
});
