import { finalTest, isComplete } from "@/lib/measured-results";

/** The same numbers on the landing page and on How we measure. */
export function MeasuredResults() {
  const { bugs, found, healthyRuns, wrongAlarms, fixesMeasured, fixed, fixedAtFirstAttempt, badFixes, badPullRequests } = finalTest;
  const of = (count: number) => (fixesMeasured === 0 ? "Not measured yet" : `${count} of ${fixesMeasured}`);
  return (
    <>
      <dl className="mt-4 divide-y border-y">
        <Row term="Planted bugs found" value={`${found} of ${bugs}`} />
        <Row term="Wrong alarms in healthy runs" value={`${wrongAlarms} of ${healthyRuns}`} />
        <Row term="Bugs really fixed" value={of(fixed)} />
        <Row term="Fixed at the first attempt" value={of(fixedAtFirstAttempt)} />
        <Row term="Bad fixes, caught by hidden tests" value={of(badFixes)} />
        <Row term="Bad fixes that would become a pull request" value={of(badPullRequests)} />
      </dl>
      {isComplete ? null : (
        <p className="mt-4 max-w-prose text-sm">
          <strong>Repairs are still being measured:</strong> {fixesMeasured} of {bugs} bugs so far. The free AI service
          allows only a few repairs a day.
        </p>
      )}
    </>
  );
}

export function Row({ term, value }: { term: string; value: string }) {
  return (
    <div className="flex justify-between gap-4 py-2">
      <dt className="text-muted-foreground">{term}</dt>
      <dd className="text-right font-semibold">{value}</dd>
    </div>
  );
}
