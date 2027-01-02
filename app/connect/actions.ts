"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAuth } from "@/lib/auth/auth";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db/client";
import { readDatabaseUrl } from "@/lib/env";
import { connectSite as connect } from "@/lib/projects/connect-site";
import { ProjectError } from "@/lib/projects/manage";

export async function signIn(): Promise<void> {
  const auth = getAuth();
  if (!auth) redirect("/connect");
  const { url } = await auth.api.signInSocial({
    body: { provider: "github", callbackURL: "/account", errorCallbackURL: "/connect" },
    headers: await headers(),
  });
  if (!url) throw new Error("GitHub login did not return an address.");
  redirect(url);
}

export async function connectSite(_: string | null, form: FormData): Promise<string | null> {
  const viewer = await requireViewer();
  const text = (name: string) => form.get(name) ?? "";
  let next: string;
  try {
    const input = { name: text("name"), url: text("url"), level: text("level"), repo: text("repo"), branch: text("branch") };
    next = await connect(getDb(), viewer.id, input, { secret: readDatabaseUrl("DATABASE_URL") });
  } catch (error) {
    if (error instanceof ProjectError) return error.message;
    console.error("Could not connect a site:", error);
    return "The site could not be saved. Try again in a minute.";
  }
  redirect(next);
}
