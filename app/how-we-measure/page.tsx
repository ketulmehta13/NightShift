import type { Metadata } from "next";
import { layerClass } from "@/components/layers/layer-class";
import { LayerStack } from "@/components/layers/layered-card";
import { MeasuredResults, Row } from "@/components/measured-results";
import { formatDate } from "@/lib/format";
import { checkedAt, classifier, development, finalTest, models, rightNames } from "@/lib/measured-results";
import { siteConfig } from "@/lib/site-config";

export const metadata: Metadata = {
  title: "How we measure",
  description: "Measured results of finding and fixing planted bugs, known limits, and what is sent to the AI service.",
};

const heading = "mt-8 text-[28px] leading-9";
const kinds = { api: "API", interface: "Interface", login: "Login", link: "Broken links", slow: "Slow pages" };
const groups = {
  api_error: "API error", broken_link: "Broken link", interface_error: "Interface error", login: "Login",
  page_down: "Page down", slow_page: "Slow page",
};
type Group = keyof typeof groups;

export default function HowWeMeasurePage() {
  const { averageTokens, averageRequests, averageSeconds, allowedAsPullRequest, fixesMeasured, missed } = finalTest;
  const foundRate = finalTest.found / finalTest.bugs;
  return (
    <LayerStack>
      <section className={layerClass}>
        <h1 className="text-4xl sm:text-5xl">How we measure</h1>
        <p className="mt-4 max-w-prose text-muted-foreground">
          Demo Notes is a small app made for this test. We plant one bug at a time, 30 in all, and run the same check and
          the same fixing agent as on a real night. Ten bugs were used while building. The results below are for the other
          20, plus 20 runs with no bug.
        </p>

        <h2 className={heading}>Results</h2>
        <MeasuredResults />
        <p className="mt-4 max-w-prose">
          Our targets are to find at least 90%, to raise at most one wrong alarm in 20 healthy runs, and never to propose a
          bad fix. Finding {foundRate >= 0.9 ? "meets" : "misses"} its target, and wrong alarms{" "}
          {finalTest.wrongAlarms <= 1 ? "meet" : "miss"} theirs.
          {missed.length > 0 ? ` Not found: ${missed.join(", ")}.` : ""}
        </p>
        <div className="mt-6 overflow-x-auto" tabIndex={0} role="region" aria-label="Results for each kind of bug">
          <table className="w-full text-left">
            <caption className="text-left font-semibold">Each kind of bug</caption>
            <thead>
              <tr className="border-b text-sm text-muted-foreground">
                {["Kind", "Found", "Fixed"].map((title) => (
                  <th key={title} scope="col" className="py-2 pr-4 font-semibold">
                    {title}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {finalTest.byKind.map((row) => (
                <tr key={row.kind} className="border-b">
                  <th scope="row" className="py-2 pr-4 font-semibold">
                    {kinds[row.kind]}
                  </th>
                  <td className="py-2 pr-4">
                    {row.found} of {row.bugs}
                  </td>
                  <td className="py-2">{row.fixesMeasured === 0 ? "Not measured yet" : `${row.fixed} of ${row.fixesMeasured}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2 className={heading}>What the words mean</h2>
        <ul className="mt-4 list-disc space-y-2 pl-6">
          <li>
            <strong>Found:</strong> the step fails at least two times out of three, or is unusually slow compared with the
            20 healthy runs.
          </li>
          <li>
            <strong>Fixed:</strong> the change passes a second set of tests that the agent never sees. Slow pages are only
            reported, so they count as not fixed.
          </li>
          <li>
            <strong>First attempt and full loop:</strong> the agent may try three times. We also count how many bugs the
            first try alone would have fixed.
          </li>
        </ul>

        <h2 className={heading}>Cost of a repair</h2>
        {averageTokens === null ? (
          <p className="mt-4">Not measured yet.</p>
        ) : (
          <dl className="mt-4 divide-y border-y">
            <Row term="Average tokens" value={averageTokens.toLocaleString("en")} />
            <Row term="Average AI requests" value={averageRequests!.toFixed(1)} />
            <Row term="Average time" value={`${averageSeconds} seconds`} />
            <Row term="Allowed to become a pull request" value={`${allowedAsPullRequest} of ${fixesMeasured}`} />
            <Row term="Model" value={models.join(", ")} />
          </dl>
        )}
        <p className="mt-4 max-w-prose text-muted-foreground">
          Fixes that touch login code are never allowed to become a pull request, even when they are right.
        </p>

        <h2 className={heading}>Naming the kind of problem</h2>
        <p className="mt-2 max-w-prose">
          Fixed rules name each problem. We also trained a small text model on {classifier.problems} problems from{" "}
          {classifier.projects} invented websites, and always tested it on a website it had not seen. The score is macro F1,
          where 1 is perfect.
        </p>
        <dl className="mt-4 divide-y border-y">
          <Row term="Rules, all kinds" value={classifier.rules.macroF1.toFixed(2)} />
          <Row term="Model, all kinds" value={classifier.model.macroF1.toFixed(2)} />
          {(Object.keys(groups) as Group[]).map((group) => (
            <Row
              key={group}
              term={groups[group]}
              value={`Rules ${classifier.rules.byGroup[group].toFixed(2)}, model ${classifier.model.byGroup[group].toFixed(2)}`}
            />
          ))}
        </dl>
        <p className="mt-4 max-w-prose">
          The model looks better here, but these websites share one template that we wrote. Demo Notes is a fairer test,
          because the model never trained on it.
        </p>
        <p className="mt-4 max-w-prose">
          Of the {rightNames.total} Demo Notes bugs that made a step fail, the rules named {rightNames.rules} correctly and
          the model {rightNames.model}.{" "}
          {rightNames.model > rightNames.rules
            ? "The model still has to prove itself on real sites."
            : "So the site uses the rules, and the model is not in use."}
        </p>

        <h2 className={heading}>Known limits</h2>
        <ul className="mt-4 list-disc space-y-2 pl-6">
          <li>The demo app is small and its bugs are simple. Real projects are harder.</li>
          <li>The check sees only the steps in the config. A broken page that no step visits is missed.</li>
          <li>We wrote both the bugs and the steps, so finding them is easier than on a site we do not know.</li>
          <li>The speed results come from one computer, not from 20 different nights.</li>
          <li>Speed is judged only after 14 nights.</li>
          <li>GitHub and Vercel can start a nightly run late, or skip it.</li>
          <li>Each bug was repaired once. AI answers vary, so another run can differ.</li>
        </ul>

        <h2 className={heading}>What is sent to the AI service</h2>
        <p className="mt-2 max-w-prose">
          Only Level 3 uses AI, and only when a step fails and fixing is turned on. It sends the error, the file names, the
          files that may hold the cause, and test results. Your own key is used, and it never reaches {siteConfig.name}. The
          default service is Google Gemini. On its free plan, Google may use what is sent to improve its products, so do not
          use it with private code. Quick checks and nightly watches send nothing to an AI service.
        </p>

        <h2 className={heading}>Earlier results</h2>
        <p className="mt-2 max-w-prose text-muted-foreground">
          On the ten bugs used while building, {development.found} of {development.checked} were found.
          {checkedAt ? ` Finding was last measured on ${formatDate(checkedAt)}.` : ""}
        </p>
      </section>
    </LayerStack>
  );
}
