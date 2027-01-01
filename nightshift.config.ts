import { expect } from "@playwright/test";
import { siteConfig } from "./lib/site-config";
import { defineConfig } from "./worker/check/config";

export default defineConfig({
  url: siteConfig.url,
  steps: [
    {
      name: "Open home",
      run: async (page) => {
        await page.goto("/");
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      },
    },
    {
      name: "Open the sample report",
      run: async (page) => {
        await page.goto("/");
        await page.getByRole("link", { name: "Read the sample report" }).click();
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(
          "Morning report for Demo Notes",
        );
      },
    },
  ],
});
