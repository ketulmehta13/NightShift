import { attachDatabasePool } from "@vercel/functions";
import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { Pool } from "pg";
import { readDatabaseUrl } from "@/lib/env";
import * as schema from "./schema";

/** Any Postgres driver, so tests can run on an in-memory database. */
export type Database = PgDatabase<PgQueryResultHKT, typeof schema>;

let db: Database | undefined;

/** Connects on first use, so the build needs no database. */
export function getDb(): Database {
  if (!db) {
    const pool = new Pool({
      connectionString: readDatabaseUrl("DATABASE_URL"),
      max: 5,
      connectionTimeoutMillis: 10_000,
    });
    pool.on("error", (error) => console.error("Postgres pool error:", error.message));
    attachDatabasePool(pool);
    db = drizzle({ client: pool, schema });
  }
  return db;
}
