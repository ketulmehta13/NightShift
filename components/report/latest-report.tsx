import Link from "next/link";
import { connection } from "next/server";
import { buttonVariants } from "@/components/ui/button";
import { getDb } from "@/lib/db/client";
import { formatDate } from "@/lib/format";
import { getLatestPublicRun } from "@/lib/reports/get-latest-report";

async function loadLatest() {
  try {
    return { ok: true, run: await getLatestPublicRun(getDb()) } as const;
  } catch (error) {
    console.error("Could not load the latest report:", error);
    return { ok: false } as const;
  }
}

export async function LatestReport() {
  await connection();
  const latest = await loadLatest();
  if (!latest.ok) return <p className="text-muted-foreground">The latest report could not be loaded.</p>;
  if (!latest.run) return <p className="text-muted-foreground">No real run has finished yet.</p>;
  const { runId, projectId, projectName, startedAt } = latest.run;
  return (
    <>
      <p className="text-muted-foreground">
        <Link href={`/projects/${projectId}`} className="text-primary underline">
          {projectName}
        </Link>
        , {formatDate(startedAt)}
      </p>
      <Link href={`/reports/${runId}`} className={buttonVariants({ size: "lg", className: "mt-4" })}>
        Read the latest report
      </Link>
    </>
  );
}
