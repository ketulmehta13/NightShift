import { ChevronRightIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SubmitButton } from "@/components/connect/submit-button";
import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";
import { buttonVariants } from "@/components/ui/button";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db/client";
import { formatDate } from "@/lib/format";
import { listOwnProjects, MAX_PROJECTS } from "@/lib/projects/manage";
import { deleteAccount, signOut } from "./actions";

export const metadata: Metadata = { title: "My sites", robots: { index: false } };

export default async function AccountPage() {
  const viewer = await requireViewer();
  const projects = await listOwnProjects(getDb(), viewer.id);
  return (
    <LayerStack>
      <section className={layerClass}>
        <h1 className="text-4xl sm:text-5xl">My sites</h1>
        <p className="mt-4 text-muted-foreground">Signed in as {viewer.name}</p>
        {projects.length === 0 ? (
          <p className="mt-8">You have not connected a site yet.</p>
        ) : (
          <ul className="mt-8 space-y-4">
            {projects.map((project) => (
              <li key={project.id}>
                <Link
                  href={project.level === 2 || project.verifiedAt ? `/projects/${project.id}` : `/projects/${project.id}/settings`}
                  className="flex items-center justify-between gap-4 rounded-lg border border-input p-4"
                >
                  <span className="min-w-0">
                    <span className="block text-xl font-bold">{project.name}</span>
                    <span className="block text-sm text-muted-foreground">
                      {project.isPublic ? "Public" : "Private"}.{" "}
                      {project.level !== 2 && !project.verifiedAt
                        ? "Not connected yet: finish the setup."
                        : project.lastRun
                          ? `Last checked ${formatDate(project.lastRun)}.`
                          : "Connected. The first check runs tonight."}
                    </span>
                  </span>
                  <ChevronRightIcon aria-hidden="true" className="size-6 shrink-0" />
                </Link>
              </li>
            ))}
          </ul>
        )}
        {projects.length < MAX_PROJECTS ? (
          <Link href="/connect" className={buttonVariants({ size: "lg", className: "mt-8" })}>
            Connect a site
          </Link>
        ) : (
          <p className="mt-8 text-muted-foreground">You have reached the limit of {MAX_PROJECTS} sites.</p>
        )}
        <div className="mt-8 flex flex-wrap gap-4 border-t pt-8">
          <form action={signOut}>
            <SubmitButton variant="outline">Sign out</SubmitButton>
          </form>
          <form action={deleteAccount}>
            <SubmitButton
              variant="destructive"
              question="Delete your account, your sites and all their reports? This cannot be undone."
            >
              Delete my account
            </SubmitButton>
          </form>
        </div>
      </section>
    </LayerStack>
  );
}
