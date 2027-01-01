import { createHash, createHmac } from "node:crypto";
import { lt, sql } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { dailyCounts } from "@/lib/db/schema";
import { DAILY_LIMITS } from "./daily-limits";

const messages = {
  visitor: `You have used your ${DAILY_LIMITS.visitor} checks for today. Come back tomorrow.`,
  site: "This site has been checked many times today. Try again tomorrow.",
  everyone: "Today's free checks are used up. Try again tomorrow.",
} as const;

/**
 * Counts one check and returns a message when a limit is reached. Days are in UTC.
 * Visitors and sites are stored only as keyed hashes that change every day.
 */
export async function countCheck(
  db: Database,
  input: { visitor: string; site: string; secret: string; now?: Date },
): Promise<string | null> {
  const day = (input.now ?? new Date()).toISOString().slice(0, 10);
  const key = createHash("sha256").update(`daily-limits|${input.secret}`).digest();
  const hash = (kind: string, value: string) => createHmac("sha256", key).update(`${day}|${kind}|${value}`).digest("hex");

  const order = ["visitor", "site", "everyone"] as const;
  for (const kind of order) {
    const value = kind === "everyone" ? "" : input[kind];
    const [row] = await db
      .insert(dailyCounts)
      .values({ key: hash(kind, value), day, count: 1 })
      .onConflictDoUpdate({ target: dailyCounts.key, set: { count: sql`${dailyCounts.count} + 1` } })
      .returning({ count: dailyCounts.count });
    if (row!.count > DAILY_LIMITS[kind]) return messages[kind];
    if (kind === "everyone" && row!.count === 1) await db.delete(dailyCounts).where(lt(dailyCounts.day, day));
  }
  return null;
}
