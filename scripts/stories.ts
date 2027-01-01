import { config } from "dotenv";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { z } from "zod";
import * as schema from "@/lib/db/schema";
import { readDatabaseUrl } from "@/lib/env";
import { siteConfig } from "@/lib/site-config";
import { listStories, publishStory, unpublishStory } from "@/lib/stories/publish-story";

config({ path: [".env.local", ".env"], quiet: true });

const usage = "Use: npm run stories -- list | publish <id> | unpublish <id>";

async function main() {
  const [command, id] = process.argv.slice(2);
  const pool = new Pool({ connectionString: readDatabaseUrl("DATABASE_URL_UNPOOLED"), max: 1 });
  const db = drizzle({ client: pool, schema });
  try {
    if (command === "list") {
      const stories = await listStories(db);
      if (stories.length === 0) console.log("There are no stories.");
      for (const story of stories) {
        console.log(`\n${story.id}  [${story.publishedAt ? "public" : "private"}, ${story.status}]`);
        console.log(`${story.project}: ${story.headline}\n${story.privateText}`);
        if (story.fixSummary) console.log(`Fix: ${story.fixSummary}`);
        if (story.prUrl) console.log(`Pull request: ${story.prUrl}`);
        if (story.diff) console.log(story.diff);
      }
    } else if ((command === "publish" || command === "unpublish") && z.uuid().safeParse(id).success) {
      await (command === "publish" ? publishStory : unpublishStory)(db, id!);
      console.log(command === "publish" ? `Public: ${siteConfig.url}/stories/${id}` : "The story is private again.");
    } else {
      throw new Error(usage);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
