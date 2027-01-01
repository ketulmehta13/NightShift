import { ExternalLinkIcon } from "lucide-react";
import { SampleLabel } from "@/components/report/sample-label";
import { StatusBadge } from "@/components/report/status-badge";
import { buttonVariants } from "@/components/ui/button";
import type { PublicStory } from "@/lib/schemas/report";

const groupLabels: Record<NonNullable<PublicStory["group"]>, string> = {
  page_down: "Page down",
  api_error: "API error",
  login: "Login",
  broken_link: "Broken link",
  interface_error: "Interface error",
  slow_page: "Slow page",
  accessibility: "Accessibility",
  other: "Other",
};

export function StoryCard({ story, isSample }: { story: PublicStory; isSample: boolean }) {
  const { fix } = story;
  const proof = fix?.proof;
  return (
    <article>
      {/* On phones the report, and its own label, are hidden behind the story. */}
      {isSample ? (
        <div className="mb-6 sm:hidden">
          <SampleLabel />
        </div>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {story.status ? <StatusBadge status={story.status} /> : null}
        {story.group ? (
          <span className="text-sm text-muted-foreground">{groupLabels[story.group]}</span>
        ) : null}
      </div>
      <h2 className="mt-4 text-[28px] leading-9">{story.headline}</h2>
      <p className="mt-4 max-w-prose whitespace-pre-line">{story.text}</p>

      {proof ? (
        <>
          <h3 className="mt-8 font-bold">Proof</h3>
          <dl className="mt-2 divide-y border-y">
            <Row term="New test before the fix" value={proof.testFailedBefore ? "Failed" : "Passed"} />
            <Row term="New test after the fix" value={proof.testPassedAfter ? "Passed" : "Failed"} />
            <Row term="Tests that passed before" value={proof.existingTestsPass ? "Still pass" : "Some now fail"} />
            <Row term="Fix attempts" value={String(fix.attempts)} />
            <Row term="Size of the change" value={`${proof.filesChanged} files, ${proof.linesChanged} lines`} />
          </dl>
        </>
      ) : null}

      {fix?.prUrl ? (
        <a href={fix.prUrl} className={buttonVariants({ size: "lg", className: "mt-8" })}>
          Review on GitHub <ExternalLinkIcon aria-hidden="true" />
        </a>
      ) : isSample && fix?.outcome === "pull_request" ? (
        <p className="mt-8 text-sm text-muted-foreground">
          In a real report, a link to the pull request appears here.
        </p>
      ) : null}
    </article>
  );
}

function Row({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </div>
  );
}
