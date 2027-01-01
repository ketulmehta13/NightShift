import { ExternalLinkIcon, LockIcon } from "lucide-react";
import { SampleLabel } from "@/components/report/sample-label";
import { StatusBadge } from "@/components/report/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/lib/format";
import type { PublicStory } from "@/lib/schemas/report";
import { cn } from "@/lib/utils";

const groupLabels: Record<PublicStory["group"], string> = {
  page_down: "Page down",
  api_error: "API error",
  login: "Login",
  broken_link: "Broken link",
  interface_error: "Interface error",
  slow_page: "Slow page",
  accessibility: "Accessibility",
  other: "Other",
};

export function StoryCard({
  story,
  isSample,
  labelOnPhonesOnly = false,
  asPage = false,
}: {
  story: PublicStory;
  isSample: boolean;
  /** Over a report, larger screens still show the report's own sample label. */
  labelOnPhonesOnly?: boolean;
  asPage?: boolean;
}) {
  const { fix } = story;
  const proof = fix?.proof;
  const Headline = asPage ? "h1" : "h2";
  const Section = asPage ? "h2" : "h3";
  return (
    <article>
      {isSample ? (
        <div className={cn("mb-6", labelOnPhonesOnly && "sm:hidden")}>
          <SampleLabel />
        </div>
      ) : null}
      {story.ownerOnly && !story.ownerOnly.isPublished ? (
        <p className="mb-4 flex items-center gap-2 text-sm font-semibold">
          <LockIcon aria-hidden="true" className="size-4" /> Private. Only you can see this.
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <StatusBadge status={story.status} />
        <span className="text-sm text-muted-foreground">{groupLabels[story.group]}</span>
      </div>
      <Headline className={cn("mt-4", asPage ? "text-4xl sm:text-5xl" : "text-[28px] leading-9")}>
        {story.headline}
      </Headline>
      <p className="mt-4 max-w-prose whitespace-pre-line">{story.text}</p>

      <dl className="mt-8 divide-y border-y">
        <Row term="First seen" value={formatDate(story.firstSeen)} />
        <Row term="Last seen" value={formatDate(story.lastSeen)} />
        <Row term="Seen in" value={`${story.timesSeen} ${story.timesSeen === 1 ? "check" : "checks"}`} />
      </dl>

      {proof ? (
        <>
          <Section className="mt-8 text-xl font-bold">Proof</Section>
          <dl className="mt-2 divide-y border-y">
            <Row term="New test before the fix" value={proof.testFailedBefore ? "Failed" : "Passed"} />
            <Row term="New test after the fix" value={proof.testPassedAfter ? "Passed" : "Failed"} />
            <Row term="Tests that passed before" value={proof.existingTestsPass ? "Still pass" : "Some now fail"} />
            <Row term="Fix attempts" value={String(fix.attempts)} />
            <Row term="Size of the change" value={`${proof.filesChanged} files, ${proof.linesChanged} lines`} />
          </dl>
        </>
      ) : null}

      {story.ownerOnly?.summary ? (
        <>
          <Section className="mt-8 text-xl font-bold">What was tried</Section>
          <p className="mt-2 max-w-prose whitespace-pre-line">{story.ownerOnly.summary}</p>
        </>
      ) : null}
      {story.ownerOnly?.diff ? (
        <>
          <Section className="mt-8 text-xl font-bold">Code change</Section>
          <pre tabIndex={0} aria-label="Code change" className="mt-2 max-h-96 overflow-auto rounded-lg border bg-layer p-4 font-mono text-sm">
            {story.ownerOnly.diff}
          </pre>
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
