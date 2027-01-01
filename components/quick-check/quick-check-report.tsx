import { CircleCheckIcon, CircleHelpIcon, TriangleAlertIcon } from "lucide-react";
import type { QuickCheckResult } from "@/lib/quick-check/result";
import { cn } from "@/lib/utils";

type Kind = "good" | "problem" | "unknown";
type Fact = { kind: Kind; title: string; text: string };

const looks = {
  good: { icon: CircleCheckIcon, word: "Good", colour: "text-fixed" },
  problem: { icon: TriangleAlertIcon, word: "Problem", colour: "text-problem" },
  unknown: { icon: CircleHelpIcon, word: "Not checked", colour: "text-muted-foreground" },
} as const;

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function describeResult(result: QuickCheckResult): Fact[] {
  const { status, responseMs, redirects, isHttps, page, links } = result;
  const facts: Fact[] = [
    status < 400
      ? { kind: "good", title: "The page opens", text: `It answered with status ${status}.` }
      : status === 401 || status === 403 || status === 429
        ? { kind: "unknown", title: "The site refused this check", text: `It answered with status ${status}. It may still work for visitors.` }
        : { kind: "problem", title: "The page does not open", text: `It answered with status ${status}.` },
    {
      kind: responseMs < 3000 ? "good" : "problem",
      title: responseMs < 3000 ? "The server answers quickly" : "The server is slow to answer",
      text: `${responseMs} ms from our server${redirects > 0 ? `, including ${count(redirects, "redirect", "redirects")}` : ""}. Measured once, so it can vary.`,
    },
    isHttps
      ? { kind: "good", title: "The connection is encrypted", text: "The page uses https." }
      : { kind: "problem", title: "The connection is not encrypted", text: "The page uses http, so others on the network can read it." },
  ];
  if (!page) return [...facts, { kind: "unknown", title: "Page content", text: "The address did not return a readable web page." }];
  if (status >= 400) return facts;

  facts.push(
    links.broken.length > 0
      ? { kind: "problem", title: count(links.broken.length, "broken link", "broken links"), text: `Found in ${links.checked} of ${count(links.found, "link", "links")} to the same site.` }
      : links.checked > 0
        ? { kind: "good", title: "No broken links found", text: `Checked ${links.checked} of ${count(links.found, "link", "links")} to the same site.` }
        : { kind: "unknown", title: "Links", text: "No links to the same site could be checked." },
  );
  const missing = [
    page.fieldsWithoutLabel > 0 && count(page.fieldsWithoutLabel, "form field has no label", "form fields have no label"),
    page.buttonsWithoutName > 0 && count(page.buttonsWithoutName, "button has no name", "buttons have no name"),
    page.imagesWithoutText > 0 && count(page.imagesWithoutText, "image has no text alternative", "images have no text alternative"),
    !page.hasTitle && "the page has no title",
    !page.hasLanguage && "the page does not say which language it uses",
  ].filter((item) => item !== false);
  facts.push(
    missing.length > 0
      ? { kind: "problem", title: "Some labels are missing", text: `Screen readers need them: ${missing.join(", ")}.` }
      : { kind: "good", title: "No missing labels found", text: "Form fields, buttons and images have names for screen readers." },
  );
  return facts;
}

export function QuickCheckReport({ result, headingLevel }: { result: QuickCheckResult; headingLevel: 2 | 3 }) {
  const facts = describeResult(result);
  const problems = facts.filter((fact) => fact.kind === "problem").length;
  const Heading = `h${headingLevel}` as const;
  return (
    <section aria-label="Result">
      <Heading className="text-[28px] leading-9 font-bold">
        {problems === 0 ? "No problems found" : `${count(problems, "thing", "things")} to look at`}
      </Heading>
      <p className="mt-2 font-mono text-sm break-all text-muted-foreground">{result.address}</p>
      <ul className="mt-4 divide-y border-y">
        {facts.map(({ kind, title, text }) => {
          const { icon: Icon, word, colour } = looks[kind];
          return (
            <li key={title} className="flex gap-3 py-4">
              <Icon aria-hidden="true" className={cn("mt-0.5 size-5 shrink-0", colour)} />
              <div className="min-w-0">
                <p className="font-semibold">
                  <span className="sr-only">{word}: </span>
                  {title}
                </p>
                <p className="text-muted-foreground">{text}</p>
              </div>
            </li>
          );
        })}
      </ul>
      {result.links.broken.length > 0 ? (
        <ul className="mt-4 space-y-1">
          {result.links.broken.map(({ path, status }) => (
            <li key={path} className="font-mono text-sm break-all">
              {path} ({status})
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-6 max-w-prose text-muted-foreground">
        This is a quick look at one page, before any JavaScript runs. It does not press buttons or send forms. Finding the
        cause of a problem and fixing it needs access to the site’s code repository.
      </p>
    </section>
  );
}
