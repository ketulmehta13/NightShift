import { siteConfig } from "@/lib/site-config";

export const WORKFLOW_PATH = ".github/workflows/nightshift.yml";
export const CONFIG_PATH = "nightshift.config.mjs";

export const workflowFile = (projectId: string, branchNote: string) => `name: ${siteConfig.name}

on:
  schedule:
    # Every night at 21:37 UTC. Change it if your night is at another time.
    - cron: "37 21 * * *"
  # Adds a "Run workflow" button. Runs count only on the ${branchNote} branch.
  workflow_dispatch:

permissions: {}

jobs:
  night:
    uses: ${siteConfig.repository}/.github/workflows/check-and-fix.yml@main
    permissions:
      contents: write
      pull-requests: write
      id-token: write
    with:
      project: ${projectId}
      config: ${CONFIG_PATH}
    secrets:
      LLM_API_KEY: \${{ secrets.LLM_API_KEY }}
`;

export const configFile = (url: string) => `// What a visitor does on your site. Each step starts in a fresh browser.
// Use a test account and test data. Never send real messages or payments.
export default {
  url: ${JSON.stringify(url)},
  steps: [
    {
      name: "Open home",
      run: async (page) => {
        await page.goto("/");
        await page.getByRole("heading", { level: 1 }).first().waitFor();
      },
    },
  ],
};
`;

export const fixSection = `  // Inside the config, after "steps". All commands run in "directory".
  fix: {
    directory: ".",
    install: "npm ci",
    start: "npm start",
    url: "http://127.0.0.1:3000",
    test: "npm test",
    testOne: "npx vitest run {file}",
    testPath: "tests/nightshift-{id}.test.ts",
    typecheck: "npx tsc --noEmit",
    build: "npm run build",
  },
`;
