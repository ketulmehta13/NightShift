"use server";

import { eq } from "drizzle-orm";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db/client";
import { projects } from "@/lib/db/schema";
import { deleteProject, getOwnProject, ownsStory, setProjectPublic } from "@/lib/projects/manage";
import { provesOwnership } from "@/lib/projects/verify-site";
import { countCheck } from "@/lib/quick-check/limits";
import { readDatabaseUrl } from "@/lib/env";
import { publishStory, unpublishStory } from "@/lib/stories/publish-story";

// Every action checks the signed-in person again, because anyone can call one directly.

export async function verifySite(id: string): Promise<string | null> {
  const viewer = await requireViewer();
  const project = await getOwnProject(getDb(), viewer.id, id);
  if (!project || project.level !== 2) return "This site was not found.";
  const limit = await countCheck(getDb(), {
    visitor: viewer.id,
    site: new URL(project.url).hostname,
    secret: readDatabaseUrl("DATABASE_URL"),
  });
  if (limit) return limit;
  if (!(await provesOwnership(project.url, project.verifyCode))) {
    return "The code was not found yet. DNS changes can take an hour. Check it and try again.";
  }
  await getDb().update(projects).set({ verifiedAt: new Date() }).where(eq(projects.id, project.id));
  refresh();
  return null;
}

export async function changeVisibility(id: string, isPublic: boolean): Promise<void> {
  const viewer = await requireViewer();
  await setProjectPublic(getDb(), viewer.id, id, isPublic);
  refresh();
}

export async function changeStory(storyId: string, publish: boolean): Promise<void> {
  const viewer = await requireViewer();
  if (!(await ownsStory(getDb(), viewer.id, storyId))) return;
  await (publish ? publishStory : unpublishStory)(getDb(), storyId);
  refresh();
}

export async function removeProject(id: string): Promise<void> {
  const viewer = await requireViewer();
  await deleteProject(getDb(), viewer.id, id);
  redirect("/account");
}
