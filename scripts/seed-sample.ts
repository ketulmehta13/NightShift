import { config } from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "@/lib/db/schema";
import { readDatabaseUrl } from "@/lib/env";
import { seedSampleReport } from "@/lib/reports/sample-report";
import { SAMPLE_RUN_ID } from "@/lib/site-config";

config({ path: [".env.local", ".env"], quiet: true });

async function main() {
  const pool = new Pool({ connectionString: readDatabaseUrl("DATABASE_URL_UNPOOLED"), max: 1 });
  try {
    await seedSampleReport(drizzle({ client: pool, schema }));
    console.log(`Sample report saved: /reports/${SAMPLE_RUN_ID}`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
