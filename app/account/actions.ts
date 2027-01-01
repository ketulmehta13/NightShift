"use server";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth/auth";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db/client";
import { users } from "@/lib/db/schema";

export async function signOut(): Promise<void> {
  await getAuth()?.api.signOut({ headers: await headers() });
  redirect("/");
}

/** Removes the person, their sign-ins, and all their sites and reports. */
export async function deleteAccount(): Promise<void> {
  const viewer = await requireViewer();
  await getAuth()?.api.signOut({ headers: await headers() });
  await getDb().delete(users).where(eq(users.id, viewer.id));
  redirect("/");
}
