import { defineConfig, devices } from "@playwright/test";
import { testAuth } from "./tests/e2e/accounts";

// Set E2E_BASE_URL to test a deployed site. Otherwise the tests start the
// production build against an in-memory Postgres. Run `npm run build` first.
const deployedUrl = process.env.E2E_BASE_URL;
const port = 3100;

export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: true,
  workers: 3,
  reporter: "list",
  use: { baseURL: deployedUrl ?? `http://localhost:${port}`, trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: deployedUrl
    ? undefined
    : [
        { command: "npx tsx tests/e2e/database.ts", port: 5499, reuseExistingServer: false },
        {
          command: `npx next start -p ${port}`,
          port,
          reuseExistingServer: false,
          env: { ...testAuth, DATABASE_URL: "postgresql://postgres:postgres@127.0.0.1:5499/postgres" },
        },
      ],
});
