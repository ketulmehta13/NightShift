import { getDb } from "@/lib/db/client";
import { receiveReport } from "@/lib/reports/receive-report";
import { githubKeys } from "@/lib/reports/verify-token";

export async function POST(request: Request) {
  try {
    const { status, body } = await receiveReport(request, { db: getDb, keys: githubKeys });
    return Response.json(body, { status });
  } catch (error) {
    console.error("Could not store a report:", error);
    return Response.json({ error: "The report could not be stored. Try again." }, { status: 503 });
  }
}
