import { and, asc, count, desc, eq, isNotNull, max } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "@/lib/db/client";
import { problems, projects, runs, stories } from "@/lib/db/schema";
import { parseAddress } from "@/lib/quick-check/run-quick-check";
import { RefusedError } from "@/lib/quick-check/safe-fetch";

export const MAX_PROJECTS = 3;

const newProjectSchema = z
  .object({
    name: z.string().trim().max(80, "Use a shorter name."),
    url: z.string().trim().min(1, "Enter the address of the live site.").max(500),
    level: z.enum(["2", "3"], { error: "Choose a level." }).transform(Number),
    repo: z.string().trim().toLowerCase().transform((text) => text.replace(/^(https:\/\/)?github\.com\//, "").replace(/(\.git)?\/*$/, "")),
    branch: z.string().trim().max(200).transform((text) => text || "main"),
  })
  .refine(({ level, repo }) => level !== 3 || /^[\w.-]+\/[\w.-]+$/.test(repo), {
    error: "Enter the repository as owner/name.",
  });

/** The message can be shown to the person. */
export class ProjectError extends Error {}

/** Every function here takes the signed-in person's ID and touches only their projects. */
export async function createProject(db: Database, ownerId: string, input: unknown): Promise<string> {
  const parsed = newProjectSchema.safeParse(input);
  if (!parsed.success) throw new ProjectError(parsed.error.issues[0]!.message);
  const { level, repo, branch } = parsed.data;
  let url: URL;
  try {
    url = parseAddress(parsed.data.url);
  } catch (error) {
    throw error instanceof RefusedError ? new ProjectError(error.message) : error;
  }
  if (url.username || url.password) throw new ProjectError("Leave the sign-in details out of the address.");

  const name = parsed.data.name || url.hostname.replace(/^www\./, "").slice(0, 80);
  const [row] = await db.select({ owned: count() }).from(projects).where(eq(projects.ownerId, ownerId));
  if (row!.owned >= MAX_PROJECTS) throw new ProjectError(`You can connect up to ${MAX_PROJECTS} sites.`);
  const [project] = await db
    .insert(projects)
    .values({ ownerId, name, level, url: `${url.origin}${url.pathname}`, repoName: level === 3 ? repo : null, branch })
    .returning({ id: projects.id });
  return project!.id;
}

export function listOwnProjects(db: Database, ownerId: string) {
  return db
    .select({
      id: projects.id, name: projects.name, url: projects.url, level: projects.level,
      isPublic: projects.isPublic, verifiedAt: projects.verifiedAt, lastRun: max(runs.startedAt),
    })
    .from(projects)
    .leftJoin(runs, eq(runs.projectId, projects.id))
    .where(eq(projects.ownerId, ownerId))
    .groupBy(projects.id)
    .orderBy(asc(projects.name));
}

const owned = (ownerId: string, id: string) => and(eq(projects.id, id), eq(projects.ownerId, ownerId));

export async function getOwnProject(db: Database, ownerId: string, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [project] = await db.select().from(projects).where(owned(ownerId, id));
  if (!project) return null;
  const ownStories = await db
    .select({
      id: stories.id, headline: stories.headline, publicText: stories.publicText, publishedAt: stories.publishedAt,
      group: problems.group, status: problems.status,
    })
    .from(stories)
    .innerJoin(problems, eq(stories.problemId, problems.id))
    .where(eq(problems.projectId, id))
    .orderBy(desc(problems.lastSeen));
  return { ...project, stories: ownStories };
}
export type OwnProject = NonNullable<Awaited<ReturnType<typeof getOwnProject>>>;

/** Only a proven owner can publish, so nobody can publish reports about another person's site. */
export async function setProjectPublic(db: Database, ownerId: string, id: string, isPublic: boolean): Promise<void> {
  await db.update(projects).set({ isPublic }).where(and(owned(ownerId, id), isPublic ? isNotNull(projects.verifiedAt) : undefined));
}

export async function deleteProject(db: Database, ownerId: string, id: string): Promise<void> {
  await db.delete(projects).where(owned(ownerId, id));
}

export async function ownsStory(db: Database, ownerId: string, storyId: string): Promise<boolean> {
  if (!z.uuid().safeParse(storyId).success) return false;
  const rows = await db
    .select({ id: stories.id })
    .from(stories)
    .innerJoin(problems, eq(stories.problemId, problems.id))
    .innerJoin(projects, eq(problems.projectId, projects.id))
    .where(and(eq(stories.id, storyId), eq(projects.ownerId, ownerId)));
  return rows.length > 0;
}
