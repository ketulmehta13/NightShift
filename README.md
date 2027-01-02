# NightShift

NightShift uses your live website every night the way a visitor does, tests a fix for what broke, and explains it all in a morning report.

**[Open the site](https://nightshift-site-monitor.vercel.app)** and paste a link to run a quick check. No account is needed.

![The worked example: some windows of a building go dark because saving a note fails, the first fix fails its tests, and the second passes and waits for review](docs/worked-example.gif)

The night shown is an invented example. The site also has [real reports](https://nightshift-site-monitor.vercel.app/city) about itself.

## Three levels

| Level | What it does | What it needs |
| --- | --- | --- |
| 1. Quick check | Opens one page, times it, and looks for broken links and missing labels | A link |
| 2. Nightly watch | Repeats that every night and keeps the history | A GitHub login and a link. Making reports public also needs proof that the site is yours |
| 3. Test and fix | Uses the site with Playwright, and can open a pull request with a tested fix | Your repository, and your own AI key for fixes |

Finding the cause and fixing it always needs the repository. NightShift never merges anything.

## Measured results

We plant 30 known bugs in a small demo app, one at a time. Ten were used while building. These numbers are for the other 20, plus 20 runs with no bug. `npm run eval` writes them.

<!-- results:start -->
| | Result | Target |
| --- | --- | --- |
| Planted bugs found | 20 of 20 | at least 18 |
| Wrong alarms in healthy runs | 1 of 20 | at most 1 |
| Really fixed, up to three attempts | 1 of 1 |  |
| Really fixed at the first attempt | 1 of 1 |  |
| Bad fixes, caught by hidden tests | 0 of 1 |  |
| Bad fixes allowed as a pull request | 0 of 1 | 0 |
| Average cost of a repair | 18582 tokens, 115 s |  |

Repairs are still being measured: 1 of 20 bugs so far, because the free AI service allows 20 requests a day.
<!-- results:end -->

A bug counts as fixed only when a second set of tests, which the agent never sees, passes. Slow pages are reported but never repaired, so they count as not fixed. The [How we measure](https://nightshift-site-monitor.vercel.app/how-we-measure) page has more detail.

## How it works

```mermaid
flowchart LR
  subgraph repo["Your repository, on GitHub Actions"]
    check["check<br/>no keys, cannot write"] --> fix["fix<br/>has the AI key, read only"]
    fix --> publish["publish<br/>can write, never runs your code"]
    check --> report["report<br/>signs the result"]
    publish --> report
  end
  check -- "uses it like a visitor" --> live["Your live site"]
  publish -- "pull request" --> you["You decide"]
  report -- "signed by GitHub" --> site["NightShift on Vercel"]
  cron["Daily Vercel schedule"] -- "Level 2" --> live
  cron --> site
  site --> db[("Neon Postgres")]
```

## Design decisions

| Decision | Why | What it costs |
| --- | --- | --- |
| Checks and fixes run in the owner's GitHub Actions | No server to pay for, and their code and AI key stay with them | GitHub can start a night late or skip it |
| Three jobs, each with one kind of access | No job has both the AI key and write access | The run is slower, because each job installs again |
| A test must fail before the fix and pass after it | A fix without proof is only a guess | Some good fixes are refused |
| Login code is never changed by a pull request | A wrong change there can lock people out or let them in | Right login fixes stay suggestions |
| Fixed rules decide what is a problem, not AI | The same night always gives the same answer | Only the steps in the config are checked |
| Reports are signed with GitHub's own short-lived tokens | There is no shared secret to leak | Only GitHub repositories work |
| Three attempts and the median time | One slow or unlucky try does not wake anyone | A night takes three times as long |

## Known limits

- The demo app is small, we wrote both its bugs and its checks, and each bug was repaired once. Real projects are harder.
- A page that no step visits is not checked.
- Level 2 reads pages without a browser, so it misses faults that appear only when scripts run.
- Speed is judged only after 14 nights.
- On Gemini's free tier, Google may use what is sent to improve its products. Do not use it with private code.
- In a public repository, anyone signed in to GitHub can download the screenshots for 7 days, and a suggested fix for one day.
- Vercel's free plan is for personal, non-commercial use.

## Setup

You need Node.js 22.12 or later and a free [Neon](https://neon.com) database.

1. Install the packages: `npm ci`
2. Copy `.env.example` to `.env.local` and add both Neon connection strings.
3. Create the tables: `npm run db:migrate`
4. Add the sample report: `npm run db:seed`
5. Start the site: `npm run dev`

### Deploy to Vercel

1. Import the repository in Vercel.
2. Add `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
3. Add `BETTER_AUTH_SECRET` and `CRON_SECRET`, each a long random text.
4. For login, create a GitHub OAuth app. Its callback address is `https://YOUR-SITE/api/auth/callback/github`. Add `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET`. Without them, the rest of the site still works.
5. Change the address and repository in `lib/site-config.ts`, and both in `.github/workflows/check-and-fix.yml`.

Create the Neon database in Singapore, or change `regions` in `vercel.json` to match it. Deploying does not run migrations, so run `npm run db:migrate` after a schema change.

## The night check

`nightshift.config.ts` lists the steps, written with Playwright. Each step runs three times, each in a fresh browser. Two failures make it a problem, and one makes it unstable. The median time is kept. After 14 nights, a step is also reported when it is at least 300 ms slower than usual and the difference is unusual for that step.

`.github/workflows/nightly.yml` runs it every night, or when you press **Run workflow** on the Actions page. It uses `check-and-fix.yml`, the same workflow that other repositories use. Its jobs are kept apart:

- **check** runs the steps. It has no keys and no write access.
- **fix** and **publish** run only when a step fails and fixing is turned on. See below.
- **report** sends the result with a short-lived token signed by GitHub. It never runs repository code.

The site verifies the token, then removes secrets and private addresses before storing the report.

To try the steps on your computer without sending a report, run `npm run check`.

People connect their own sites on the [Connect page](https://nightshift-site-monitor.vercel.app/connect), which writes the two files for them. To connect a repository that belongs to nobody's account, such as this one, use its numeric GitHub ID. Leave out `--public` to keep its reports private:

```
npm run db:add-project -- --name "My site" --url https://example.com --repo-id 123456 --public
```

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

The workflow uses Gemini's free tier, which allows 20 requests a day. One repair usually needs 2 to 5. Another service that accepts OpenAI's chat format works too: set `llm_base_url` and `llm_model` in the workflow.

### Demo and evaluation

`demo-app` is a small notes app, and `eval/bugs.ts` lists the bugs to plant in it. With `LLM_API_KEY` in `.env.local`, this plants one in a temporary copy, checks it and lets the agent repair it:

```
npm run demo:repair -- save-note
npm run demo:repair -- login
```

Your files do not change and no pull request is opened. The fix for `login` touches login rules, so it must be refused.

To measure everything:

```
npm run eval                # 20 healthy runs and all 30 bugs, about 15 minutes
npm run eval -- --fix 7     # repairs the next 7 bugs that have no result yet
```

Run the second command on several days if your AI service has a daily limit. It continues where it stopped.

`ml` holds a small text model that competes with the rules for naming problems. It did better on websites like those it was trained on, but worse on Demo Notes, so the site uses the rules. See [its README](ml/README.md).

## The city

`/city` shows every public project as a building. Lit windows are steps that passed in the last check, and dark windows are steps that failed. Scaffolding has one filled step for each fix that was tried. The replay retells saved results and is never shown as live.

## Stories

Each problem gets one story, however many nights it lasts. It is marked as fixed when every step that showed it passes again.

New stories are private, even in a public project. Owners publish them in the project settings. For a project without an owner, use your computer:

```
npm run stories -- list
npm run stories -- publish STORY_ID
npm run stories -- unpublish STORY_ID
```

The public version leaves out addresses and raw error messages. A login problem can only be published after it is fixed. In a public project, visitors can always see the names of the steps and whether they passed.

## Tests

| Command | What it checks |
| --- | --- |
| `npm run lint` and `npm run typecheck` | Code style and types |
| `npm test` | Report, privacy and proof rules, with an in-memory Postgres and a fake AI model |
| `npm run build`, then `npm run test:e2e` | Pages in a browser, and that one person cannot see another's reports. No Neon account is needed |

The first browser test run needs `npx playwright install chromium`. To test a deployed site, set `E2E_BASE_URL` to its address.
