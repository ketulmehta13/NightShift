import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getAuth } from "./auth";

/** The signed-in person, or null. Read once per request. */
export const getViewer = cache(async () => {
  const requestHeaders = await headers();
  const session = await getAuth()?.api.getSession({ headers: requestHeaders });
  return session ? { id: session.user.id, name: session.user.name } : null;
});

export const getViewerId = async () => (await getViewer())?.id ?? null;

/** For pages and actions that need an account. */
export async function requireViewer() {
  const viewer = await getViewer();
  if (!viewer) redirect("/connect");
  return viewer;
}
