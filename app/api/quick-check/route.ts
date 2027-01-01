import { z } from "zod";
import { getDb } from "@/lib/db/client";
import { quickChecks } from "@/lib/db/schema";
import { readDatabaseUrl } from "@/lib/env";
import { countCheck } from "@/lib/quick-check/limits";
import { parseAddress, runQuickCheck } from "@/lib/quick-check/run-quick-check";
import { RefusedError } from "@/lib/quick-check/safe-fetch";

export const maxDuration = 30;

const bodySchema = z.object({ url: z.string().min(1).max(2000) });
const fail = (status: number, error: string) => Response.json({ error }, { status });

export async function POST(request: Request) {
  // A JSON body cannot be sent by a form on another site.
  if (!request.headers.get("content-type")?.startsWith("application/json")) return fail(415, "Send JSON.");
  const body = bodySchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return fail(400, "Enter a website address.");

  try {
    const url = parseAddress(body.data.url);
    // Vercel sets this header itself, so a visitor cannot choose the value.
    const visitor = request.headers.get("x-real-ip") ?? "unknown";
    const limit = await countCheck(getDb(), {
      visitor,
      site: url.hostname,
      secret: readDatabaseUrl("DATABASE_URL"),
    });
    if (limit) return fail(429, limit);

    const result = await runQuickCheck(url);
    await getDb()
      .insert(quickChecks)
      .values({
        urlHost: new URL(result.address).hostname,
        // Totals only. Which pages were broken is nobody else's business.
        result: { status: result.status, responseMs: result.responseMs, brokenLinks: result.links.broken.length },
      });
    return Response.json(result);
  } catch (error) {
    if (error instanceof RefusedError) return fail(422, error.message);
    console.error("A quick check failed:", error);
    return fail(503, "The check could not run. Try again in a minute.");
  }
}
