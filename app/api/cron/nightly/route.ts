import { createHash, timingSafeEqual } from "node:crypto";
import { getDb } from "@/lib/db/client";
import { runNightly } from "@/lib/nightly/run-nightly";

export const maxDuration = 300;

const digest = (text: string) => createHash("sha256").update(text).digest();

/** Vercel calls this once a day and sends the secret itself. */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  const sent = request.headers.get("authorization") ?? "";
  if (!secret || !timingSafeEqual(digest(sent), digest(`Bearer ${secret}`))) {
    return Response.json({ error: "Not allowed." }, { status: 401 });
  }
  return Response.json(await runNightly(getDb()));
}
