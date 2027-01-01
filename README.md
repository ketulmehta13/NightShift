# NightShift

NightShift will check live websites every night, test fixes for what broke and publish a clear morning report.

It is at an early stage. Each night it checks its own website and publishes the report. Problems are explained by fixed rules. Fixes are not built yet. The site also has a sample report, in which every detail is invented.

## Setup

You need Node.js 22.12 or later and a free [Neon](https://neon.com) database.

1. Install the packages: `npm install`
2. Copy `.env.example` to `.env.local` and add both Neon connection strings.
3. Create the tables: `npm run db:migrate`
4. Add the sample report: `npm run db:seed`
5. Start the site: `npm run dev`

## The night check

`nightshift.config.ts` lists the steps, written with Playwright. Each step runs in a fresh browser. If it fails, it runs twice more: two failures out of three make it a problem, and one makes it unstable.

`.github/workflows/nightly.yml` runs it every night, or when you press **Run workflow** on the Actions page. It has two jobs:

- **check** runs the steps. It has no keys and no write access.
- **report** sends the result with a short-lived token signed by GitHub. It never runs repository code.

The site verifies the token, then removes secrets and private addresses before storing the report.

To try the steps on your computer without sending a report, run `npm run check`.

To connect a repository, use its numeric GitHub ID. Leave out `--public` to keep its reports private:

```
npm run db:add-project -- --name "My site" --url https://example.com --repo-id 123456 --public
```

In a public repository, anyone signed in to GitHub can download the screenshots, which are kept for 7 days.

## Stories

Each problem gets one story, however many nights it lasts. It is marked as fixed when every step that showed it passes again.

New stories are private, even in a public project. Read and publish them from your computer:

```
npm run stories -- list
npm run stories -- publish STORY_ID
npm run stories -- unpublish STORY_ID
```

The public version leaves out addresses and raw error messages. A login problem can only be published after it is fixed. In a public project, visitors can always see the names of the steps and whether they passed.

## Deploy to Vercel

1. Import the repository in Vercel.
2. Add `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to the project.
3. Create the Neon database in Singapore, or change `regions` in `vercel.json` to match it.

Deploying does not run migrations. Run `npm run db:migrate` yourself after a schema change.

## Tests

| Command | What it checks |
| --- | --- |
| `npm run lint` and `npm run typecheck` | Code style and types |
| `npm test` | Report rules, on an in-memory Postgres |
| `npm run build`, then `npm run test:e2e` | Pages in a browser, with no Neon account needed |

The first browser test run needs `npx playwright install chromium`. To test a deployed site, set `E2E_BASE_URL` to its address.
