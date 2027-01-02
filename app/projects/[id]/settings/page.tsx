import { CircleCheckIcon, CircleDashedIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { CopyBlock } from "@/components/connect/copy-block";
import { SubmitButton } from "@/components/connect/submit-button";
import { VerifyForm } from "@/components/connect/verify-form";
import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";
import { StatusBadge } from "@/components/report/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { requireViewer } from "@/lib/auth/viewer";
import { getDb } from "@/lib/db/client";
import { getOwnProject, type OwnProject } from "@/lib/projects/manage";
import { CONFIG_PATH, configFile, fixSection, WORKFLOW_PATH, workflowFile } from "@/lib/projects/setup-files";
import { PROOF_PATH, proofRecord, proofText } from "@/lib/projects/verify-site";
import { changeStory, changeVisibility, removeProject, verifySite } from "./actions";

export const metadata: Metadata = { title: "Project settings", robots: { index: false } };

const heading = "mt-8 text-[28px] leading-9";

export default async function SettingsPage({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireViewer();
  const project = await getOwnProject(getDb(), viewer.id, (await params).id);
  if (!project) notFound();
  const isVerified = project.verifiedAt !== null;
  const isNightlyWatch = project.level === 2;
  const isConnected = isNightlyWatch || isVerified;

  return (
    <LayerStack>
      <section className={layerClass}>
        <h1 className="text-4xl sm:text-5xl">{project.name}</h1>
        <p className="mt-4 font-mono text-sm break-all">{project.url}</p>
        <p className={`mt-4 flex items-center gap-2 font-semibold ${isConnected ? "text-fixed" : ""}`}>
          {isConnected ? (
            <>
              <CircleCheckIcon aria-hidden="true" className="size-5" /> Connected
            </>
          ) : (
            <>
              <CircleDashedIcon aria-hidden="true" className="size-5" />
              Waiting for the first report
            </>
          )}
        </p>
        {isConnected ? (
          <>
            <p className="mt-2">
              {isNightlyWatch ? "It is checked every night. " : ""}
              <Link href={`/projects/${project.id}`} className="text-primary underline">
                See its history
              </Link>
            </p>
            {isNightlyWatch ? null : (
              <details className="mt-6 rounded-lg border border-input p-4">
                <summary className="cursor-pointer font-semibold">Setup steps</summary>
                <TestAndFixSetup project={project} />
              </details>
            )}
          </>
        ) : (
          <TestAndFixSetup project={project} />
        )}

        <h2 className={heading}>Who can see it</h2>
        <p className="mt-2 max-w-prose">
          {project.isPublic
            ? "Everyone can see this project, its step names and its results. Stories stay private until you publish each one."
            : "Only you can see this project."}
        </p>
        {project.isPublic || isVerified ? (
          <form action={changeVisibility.bind(null, project.id, !project.isPublic)} className="mt-4">
            <SubmitButton variant="outline">{project.isPublic ? "Make it private" : "Make it public"}</SubmitButton>
          </form>
        ) : isNightlyWatch ? (
          <details className="mt-4 rounded-lg border border-input p-4">
            <summary className="cursor-pointer font-semibold">Make it public (optional)</summary>
            <OwnershipProof project={project} />
          </details>
        ) : null}

        <h2 className={heading}>Stories</h2>
        {project.stories.length === 0 ? (
          <p className="mt-2 text-muted-foreground">No problem has been found yet.</p>
        ) : (
          <ul className="mt-4 divide-y border-y">
            {project.stories.map((story) => (
              <StoryRow key={story.id} story={story} isProjectPublic={project.isPublic} />
            ))}
          </ul>
        )}

        <h2 className={heading}>Delete</h2>
        <p className="mt-2">This removes the project with every report and story.</p>
        <form action={removeProject.bind(null, project.id)} className="mt-4">
          <SubmitButton variant="destructive" question={`Delete ${project.name} and all its reports? This cannot be undone.`}>
            Delete this project
          </SubmitButton>
        </form>
      </section>
    </LayerStack>
  );
}

function StoryRow({ story, isProjectPublic }: { story: OwnProject["stories"][number]; isProjectPublic: boolean }) {
  const isPublished = story.publishedAt !== null;
  const blocked = !isProjectPublic
    ? "Make the project public first."
    : story.group === "login" && story.status !== "fixed"
      ? "A login problem can be published only after it is fixed."
      : !story.publicText
        ? "There is no public text."
        : null;
  return (
    <li className="py-4">
      <StatusBadge status={story.status} />
      <p className="mt-2 font-semibold">
        <Link href={`/stories/${story.id}`} className="text-primary underline">
          {story.headline}
        </Link>
      </p>
      {story.publicText ? (
        <p className="mt-1 text-sm text-muted-foreground">What visitors would read: {story.publicText}</p>
      ) : null}
      {isPublished || !blocked ? (
        <form action={changeStory.bind(null, story.id, !isPublished)} className="mt-2">
          <SubmitButton variant="outline">{isPublished ? "Make this story private" : "Publish this story"}</SubmitButton>
        </form>
      ) : (
        <p className="mt-2 text-sm">{blocked}</p>
      )}
    </li>
  );
}

function OwnershipProof({ project }: { project: OwnProject }) {
  const site = new URL(project.url);
  const code = proofText(project.verifyCode);
  return (
    <>
      <p className="mt-4">
        The nightly check works without this. Before others can see the reports, prove that the site is yours: do one of
        these two things, then press the button.
      </p>
      <h3 className="mt-6 text-xl font-bold">Add a file</h3>
      <p className="mt-2">
        Put this text at <span className="font-mono text-sm break-all">{site.origin + PROOF_PATH}</span>. In a Next.js or
        Vite project, that is <span className="font-mono text-sm">public{PROOF_PATH}</span>.
      </p>
      <CopyBlock label="the proof text" text={code} />
      <h3 className="mt-6 text-xl font-bold">Or add a DNS record</h3>
      <p className="mt-2">
        Add a TXT record named <span className="font-mono text-sm break-all">{proofRecord(site.hostname)}</span> with the
        same text.
      </p>
      <VerifyForm action={verifySite.bind(null, project.id)} />
    </>
  );
}

function TestAndFixSetup({ project }: { project: OwnProject }) {
  const github = `https://github.com/${project.repoName}`;
  const link = (path: string, text: string) => (
    <a href={`${github}${path}`} className="text-primary underline">
      {text}
    </a>
  );
  return (
    <>
      <h2 className={heading}>Add two files to your repository</h2>
      <p className="mt-2">
        Both go on the <strong>{project.branch}</strong> branch of {link("", project.repoName ?? "your repository")}.
      </p>
      <h3 className="mt-6 text-xl font-bold">1. What to check</h3>
      <p className="mt-2 font-mono text-sm">{CONFIG_PATH}</p>
      <CopyBlock label="the config file" text={configFile(project.url)} />
      <h3 className="mt-6 text-xl font-bold">2. When to check</h3>
      <p className="mt-2 font-mono text-sm break-all">{WORKFLOW_PATH}</p>
      <CopyBlock label="the workflow file" text={workflowFile(project.id, project.branch)} />
      <h3 className="mt-6 text-xl font-bold">3. Run it once</h3>
      <p className="mt-2">
        Open {link("/actions", "Actions")}, choose NightShift, then “Run workflow”. It takes a few minutes. This page says
        “Connected” after the first signed report arrives.
      </p>
      <Link href={`/projects/${project.id}/settings`} prefetch={false} className={buttonVariants({ variant: "outline", size: "lg", className: "mt-4" })}>
        Look for the report again
      </Link>

      <h2 className={heading}>Turn on fixing (optional)</h2>
      <p className="mt-2 max-w-prose">
        Without this, problems are only reported. With it, parts of your code are sent to the AI service whose key you
        add. On free plans, that service may use them for training.
      </p>
      <ol className="mt-4 list-decimal space-y-4 pl-6">
        <li>
          Add your AI key as a repository secret named <span className="font-mono text-sm">LLM_API_KEY</span> in{" "}
          {link("/settings/secrets/actions/new", "Actions secrets")}. It is never sent to this site. The default service
          is Google Gemini.
        </li>
        <li>
          In {link("/settings/actions", "Actions settings")}, turn on “Allow GitHub Actions to create and approve pull
          requests”, or fixes cannot be proposed. NightShift never approves or merges one.
        </li>
        <li>
          Add a <span className="font-mono text-sm">fix</span> section to the config, with your own commands.
          <CopyBlock label="the fix section" text={fixSection} />
        </li>
      </ol>
    </>
  );
}
