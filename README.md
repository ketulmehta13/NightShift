# NightShift

NightShift will check live websites every night, test fixes for what broke and publish a clear morning report.

It is at an early stage. The site can show a sample report stored in Postgres. Every detail in that report is invented. Night checks and fixes are not built yet.

## Setup

You need Node.js 22.12 or later and a free [Neon](https://neon.com) database.

1. Install the packages: `npm install`
2. Copy `.env.example` to `.env.local` and add both Neon connection strings.
3. Create the tables: `npm run db:migrate`
4. Add the sample report: `npm run db:seed`
5. Start the site: `npm run dev`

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
