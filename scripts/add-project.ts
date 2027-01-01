import { parseArgs } from "node:util";
import { config } from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";
import * as schema from "@/lib/db/schema";
import { readDatabaseUrl } from "@/lib/env";

config({ path: [".env.local", ".env"], quiet: true });

const { values } = parseArgs({
  options: {
    name: { type: "string" },
    url: { type: "string" },
    "repo-id": { type: "string" },
    branch: { type: "string", default: "main" },
    public: { type: "boolean", default: false },
  },
});

/** Connects a repository by its GitHub ID. Running it again updates the same project. */
async function main() {
  const project = z
    .object({
      name: z.string().min(1),
      url: z.url({ protocol: /^https$/ }),
      repoId: z.string().regex(/^\d+$/),
      branch: z.string().min(1),
      isPublic: z.boolean(),
    })
    .parse({ ...values, repoId: values["repo-id"], isPublic: values.public });

  const pool = new Pool({ connectionString: readDatabaseUrl("DATABASE_URL_UNPOOLED"), max: 1 });
  try {
    const [row] = await drizzle({ client: pool, schema })
      .insert(schema.projects)
      .values({ ...project, level: 3 })
      .onConflictDoUpdate({ target: schema.projects.repoId, set: project })
      .returning({ id: schema.projects.id });
    console.log(`${project.name} is connected (${project.isPublic ? "public" : "private"}), id ${row?.id}`);
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
