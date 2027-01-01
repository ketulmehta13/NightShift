import { and, asc, desc, eq, inArray } from "drizzle-orm";
import type { Database } from "@/lib/db/client";
import { checks, problems, projects, runs, stories } from "@/lib/db/schema";
import type { PublicStory } from "@/lib/schemas/report";
import { loadStories } from "@/lib/stories/load-stories";

const MAX_BUILDINGS = 24;
/** A check never takes this long, so an older "running" run has stopped. */
const MAX_RUNNING_MS = 60 * 60 * 1000;

export type BuildingState = "working" | "problem" | "fix_proposed" | "fixed" | "unstable" | "stopped" | "running" | "unchecked";
export type Floor = {
  step: string;
  result: "passed" | "failed" | "unstable";
  /** It was broken before and passed in this run. */
  repaired: boolean;
};
export type Building = {
  id: string;
  name: string;
  isSample: boolean;
  run: { id: string; startedAt: Date } | null;
  state: BuildingState;
  /** One per step of the last run. */
  floors: Floor[];
  /** How many fixes were tried for the problem shown. */
  attempts: number;
  stories: PublicStory[];
};

/** Every public project with its last night. Only published stories are included. */
export async function getCity(db: Database, now: Date): Promise<Building[]> {
  const projectRows = await db
    .select({ id: projects.id, name: projects.name, isSample: projects.isSample })
    .from(projects)
    .where(eq(projects.isPublic, true))
    .orderBy(asc(projects.isSample), asc(projects.name))
    .limit(MAX_BUILDINGS);
  if (projectRows.length === 0) return [];

  const projectIds = projectRows.map((project) => project.id);
  const runRows = await db
    .selectDistinctOn([runs.projectId], {
      id: runs.id,
      projectId: runs.projectId,
      startedAt: runs.startedAt,
      status: runs.status,
    })
    .from(runs)
    .where(inArray(runs.projectId, projectIds))
    .orderBy(runs.projectId, desc(runs.startedAt));
  const runIds = runRows.map((run) => run.id);

  const [checkRows, publicStories, storySteps] = await Promise.all([
    runIds.length
      ? db
          .select({ runId: checks.runId, step: checks.step, result: checks.result, problemId: checks.problemId })
          .from(checks)
          .where(inArray(checks.runId, runIds))
          .orderBy(asc(checks.position), asc(checks.step))
      : [],
    loadStories(db, inArray(problems.projectId, projectIds)),
    db
      .selectDistinct({ storyId: stories.id, problemId: stories.problemId, step: checks.step })
      .from(stories)
      .innerJoin(problems, eq(stories.problemId, problems.id))
      .innerJoin(checks, eq(checks.problemId, problems.id))
      .where(and(inArray(problems.projectId, projectIds))),
  ]);

  return projectRows.map((project) => {
    const run = runRows.find((row) => row.projectId === project.id);
    if (!run) return { ...project, run: null, state: "unchecked", floors: [], attempts: 0, stories: [] };

    const results = checkRows.filter((check) => check.runId === run.id);
    const shown = publicStories.filter(
      (story) =>
        story.fixedRunId === run.id ||
        storySteps.some((row) => row.storyId === story.id && results.some((check) => check.problemId === row.problemId)),
    );
    const repairedIds = new Set(shown.filter((story) => story.fixedRunId === run.id).map((story) => story.id));
    const repairedSteps = new Set(storySteps.filter((row) => repairedIds.has(row.storyId)).map((row) => row.step));
    const floors = results.map(({ step, result }) => ({
      step,
      result,
      repaired: result === "passed" && repairedSteps.has(step),
    }));
    const isRunning = run.status === "running" && now.getTime() - run.startedAt.getTime() < MAX_RUNNING_MS;
    return {
      ...project,
      run: { id: run.id, startedAt: run.startedAt },
      state: isRunning ? "running" : run.status === "completed" ? findState(floors, shown) : "stopped",
      floors,
      attempts: Math.max(0, ...shown.map((story) => story.fix?.attempts ?? 0)),
      stories: shown,
    };
  });
}

function findState(floors: Floor[], shown: PublicStory[]): BuildingState {
  if (floors.length === 0) return "stopped";
  const failed = floors.filter((floor) => floor.result === "failed").length;
  if (failed > 0) {
    // "Fix ready" only if nothing else is broken, or the other failures would be hidden.
    const waiting = shown.filter((story) => story.status === "fix_proposed").length;
    const open = shown.some((story) => story.status === "open");
    return waiting > 0 && !open && failed <= waiting ? "fix_proposed" : "problem";
  }
  // A slow step still works, so its windows stay lit.
  if (shown.some((story) => story.group === "slow_page" && story.status === "open")) return "problem";
  if (floors.some((floor) => floor.result === "unstable")) return "unstable";
  return floors.some((floor) => floor.repaired) ? "fixed" : "working";
}
