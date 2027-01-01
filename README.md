# NightShift

NightShift will check live websites every night, test fixes for what broke and publish a clear morning report.

It is at an early stage. Each night it checks its own website and publishes the report. Problems are explained by fixed rules. A fixing agent can repair a small demo app and open a pull request, but it is not turned on for the website itself. The site also has a sample report, in which every detail is invented.

## Setup

You need Node.js 22.12 or later and a free [Neon](https://neon.com) database.

1. Install the packages: `npm install`
2. Copy `.env.example` to `.env.local` and add both Neon connection strings.
3. Create the tables: `npm run db:migrate`
4. Add the sample report: `npm run db:seed`
5. Start the site: `npm run dev`

## The night check

`nightshift.config.ts` lists the steps, written with Playwright. Each step runs in a fresh browser. If it fails, it runs twice more: two failures out of three make it a problem, and one makes it unstable.

`.github/workflows/nightly.yml` runs it every night, or when you press **Run workflow** on the Actions page. Its jobs are kept apart:

- **check** runs the steps. It has no keys and no write access.
- **fix** and **publish** run only when a step fails and fixing is turned on. See below.
- **report** sends the result with a short-lived token signed by GitHub. It never runs repository code.

The site verifies the token, then removes secrets and private addresses before storing the report.

To try the steps on your computer without sending a report, run `npm run check`.

To connect a repository, use its numeric GitHub ID. Leave out `--public` to keep its reports private:

```
npm run db:add-project -- --name "My site" --url https://example.com --repo-id 123456 --public
```

In a public repository, anyone signed in to GitHub can download the screenshots, which are kept for 7 days.

## The fixing agent

When a step fails, the agent starts a local copy of the project and repeats the step. It then writes a test that fails because of the problem, proposes a small fix and runs every test again. It stops after 3 attempts, 15 minutes or 200,000 tokens, and reports what happened.

A pull request is opened only if all of this is true:

- The new test failed at its own assertion before the fix, and passes after it.
- All existing tests, the type check and the build pass, and no existing test was changed.
- The step that failed now works on the local copy.
- At most 5 files and 150 lines change.
- No workflow files, environment files, login rules, database migrations, dependencies or test settings are touched.

Otherwise the fix is only a suggestion, which `npm run stories -- list` shows. NightShift never merges a pull request.

The work is split so that no job has both the AI key and write access:

- **fix** has the AI key and read-only access. Commands from the repository run as a separate user that cannot see the key.
- **publish** can write, but never runs code from the repository. It checks the rules again first.

To turn it on, add a `fix` section to the config, as in `nightshift.demo.config.ts`. Then, on GitHub:

1. Add the Actions secret `LLM_API_KEY`.
2. In **Settings → Actions → General**, tick **Allow GitHub Actions to create and approve pull requests**.

The workflow uses Gemini's free tier, which allows 20 requests a day. One repair usually needs 2 to 5. Google may use what is sent to the free tier to improve its products, so do not use it with private code. In a public repository, a suggested fix can also be downloaded from the run for one day.

### Demo

`demo-app` is a small notes app, and `demo-app/bugs` has bugs to plant in it. With `LLM_API_KEY`, `LLM_BASE_URL` and `LLM_MODEL` in `.env.local`, run:

```
npm run demo:repair -- save-note
npm run demo:repair -- login
```

This plants the bug in a temporary copy, checks it and lets the agent repair it. Your files do not change and no pull request is opened. The fix for `login` touches login rules, so it must be refused.

## The city

`/city` shows every public project as a building. Lit windows are steps that passed in the last check, and dark windows are steps that failed. Scaffolding has one filled step for each fix that was tried. The replay retells saved results and is never shown as live.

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
| `npm test` | Report and proof rules, with an in-memory Postgres and a fake AI model |
| `npm run build`, then `npm run test:e2e` | Pages in a browser, with no Neon account needed |

The first browser test run needs `npx playwright install chromium`. To test a deployed site, set `E2E_BASE_URL` to its address.
