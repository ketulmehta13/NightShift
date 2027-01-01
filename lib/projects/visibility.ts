import { eq, or, type SQL } from "drizzle-orm";
import { projects } from "@/lib/db/schema";

/** The signed-in person's ID, or null for a visitor. */
export type Viewer = string | null;

/** Everyone may see public projects. Only the owner may see a private one. */
export function isVisibleTo(viewer: Viewer): SQL {
  const isPublic = eq(projects.isPublic, true);
  return viewer === null ? isPublic : or(isPublic, eq(projects.ownerId, viewer))!;
}
