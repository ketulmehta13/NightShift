import { and, eq } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { checks, fixes, problems, projects, runs, stories } from "@/lib/db/schema";
import { SAMPLE_RUN_ID } from "@/lib/site-config";

export const SAMPLE_PROJECT_ID = "00000000-0000-4000-8000-000000000001";
export const SAMPLE_STORY_ID = "00000000-0000-4000-8000-000000000004";
/** The night before, with the same problem. */
export const SAMPLE_FIRST_RUN_ID = "00000000-0000-4000-8000-000000000005";
const PROBLEM_ID = "00000000-0000-4000-8000-000000000003";

/**
 * Writes the worked example. Every detail is invented, and the project is
 * marked as a sample. Running it again replaces only the sample rows.
 */
export async function seedSampleReport(db: Database): Promise<void> {
  const firstNight = new Date("2026-12-30T02:10:00Z");
  const startedAt = new Date("2026-12-31T02:10:00Z");
  const finishedAt = new Date("2026-12-31T02:19:00Z");

  await db.transaction(async (tx) => {
    await tx
      .delete(projects)
      .where(and(eq(projects.id, SAMPLE_PROJECT_ID), eq(projects.isSample, true)));

    await tx.insert(projects).values({
      id: SAMPLE_PROJECT_ID,
      name: "Demo Notes",
      url: "https://demo-notes.example",
      level: 3,
      isPublic: true,
      isSample: true,
    });
    await tx.insert(runs).values([
      {
        id: SAMPLE_FIRST_RUN_ID,
        projectId: SAMPLE_PROJECT_ID,
        githubRunId: "sample-run-0",
        startedAt: firstNight,
        finishedAt: new Date("2026-12-30T02:12:00Z"),
        status: "completed",
      },
      {
        id: SAMPLE_RUN_ID,
        projectId: SAMPLE_PROJECT_ID,
        githubRunId: "sample-run-1",
        startedAt,
        finishedAt,
        status: "completed",
      },
    ]);
    await tx.insert(problems).values({
      id: PROBLEM_ID,
      projectId: SAMPLE_PROJECT_ID,
      fingerprint: "sample-save-note-500",
      group: "api_error",
      severity: "high",
      firstSeen: firstNight,
      lastSeen: startedAt,
      status: "fix_proposed",
    });
    const night = (runId: string, home: number, save: number) => [
      { runId, position: 0, step: "Open home", result: "passed" as const, attempts: 1, durationMs: home },
      {
        runId,
        position: 1,
        step: "Save a note",
        result: "failed" as const,
        attempts: 3,
        durationMs: save,
        details: { status: 500 },
        problemId: PROBLEM_ID,
      },
    ];
    await tx.insert(checks).values([...night(SAMPLE_FIRST_RUN_ID, 610, 880), ...night(SAMPLE_RUN_ID, 640, 910)]);
    await tx.insert(fixes).values({
      problemId: PROBLEM_ID,
      runId: SAMPLE_RUN_ID,
      attempts: 2,
      outcome: "pull_request",
      // No link: this pull request is invented.
      prUrl: null,
      proof: {
        testFailedBefore: true,
        testPassedAfter: true,
        existingTestsPass: true,
        filesChanged: 2,
        linesChanged: 24,
      },
    });
    await tx.insert(stories).values({
      id: SAMPLE_STORY_ID,
      runId: SAMPLE_FIRST_RUN_ID,
      problemId: PROBLEM_ID,
      headline: "The Save button stopped working",
      privateText:
        "POST /api/notes returned 500 three times out of three. The token check rejects tokens that are still valid.",
      publicText:
        "Saving a note failed three times out of three on two nights in a row, so nobody could keep new notes. The cause was a check that treated valid sign-ins as expired. The first fix failed the tests. The second passed them, and is waiting for the owner to review.",
      publishedAt: finishedAt,
    });
  });
}
