import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/lib/db/schema";
import { seedSampleReport } from "@/lib/reports/sample-report";
import { seedPeople } from "./accounts";

/** An in-memory Postgres with the sample report and two people, used only by browser tests. */
async function main() {
  const client = await PGlite.create();
  const db = drizzle({ client, schema });
  await migrate(db, { migrationsFolder: "drizzle" });
  await seedSampleReport(db);
  await seedPeople(db);
  const server = new PGLiteSocketServer({ db: client, port: 5499, host: "127.0.0.1", maxConnections: 20 });
  await server.start();
  console.log("Test database ready");
}

main().catch((error: unknown) => {
  console.error(error);
  process.exit(1);
});
