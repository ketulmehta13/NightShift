import { inspectPage } from "./inspect-page";
import type { QuickCheckResult } from "./result";
import { RefusedError, safeFetch, type Network } from "./safe-fetch";

const MAX_PAGE_BYTES = 2 * 1024 * 1024;
const MAX_LINKS = 15;
const PAGE_TIMEOUT_MS = 10_000;
const LINKS_TIMEOUT_MS = 12_000;
const LINKS_AT_ONCE = 5;

/** Turns what a visitor typed into an address, or throws a message for them. */
export function parseAddress(input: string): URL {
  const text = input.trim();
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(text) ? text : `https://${text}`;
  try {
    const url = new URL(withScheme);
    if ((url.protocol === "http:" || url.protocol === "https:") && url.hostname) return url;
  } catch {
    // Not an address.
  }
  throw new RefusedError("address");
}

/** Reads one page and the pages it links to on the same site. It sends no forms and no cookies. */
export async function runQuickCheck(url: URL, network?: Network): Promise<QuickCheckResult> {
  const start = performance.now();
  const page = await safeFetch(url, { maxBytes: MAX_PAGE_BYTES, signal: AbortSignal.timeout(PAGE_TIMEOUT_MS), network });
  const responseMs = Math.round(performance.now() - start);
  const isHtml = page.body !== null && /html/i.test(page.contentType);
  const facts = isHtml ? inspectPage(page.body!, page.url) : null;
  const links = facts?.links ?? [];
  const chosen = page.status < 400 ? links.slice(0, MAX_LINKS) : [];
  const statuses = await checkLinks(chosen, network);

  return {
    address: shorten(page.url),
    status: page.status,
    responseMs,
    redirects: page.redirects,
    isHttps: page.url.protocol === "https:",
    page: facts && {
      hasTitle: facts.hasTitle,
      hasLanguage: facts.hasLanguage,
      fieldsWithoutLabel: facts.fieldsWithoutLabel,
      imagesWithoutText: facts.imagesWithoutText,
      buttonsWithoutName: facts.buttonsWithoutName,
      isCutShort: page.isCutShort,
    },
    links: {
      found: links.length,
      checked: statuses.filter((status) => status !== null).length,
      broken: chosen.flatMap((link, index) => {
        const status = statuses[index] ?? null;
        return status !== null && isBroken(status) ? [{ path: link.pathname.slice(0, 200), status }] : [];
      }),
    },
  };
}

/** Pages that need a login, or that refuse robots, are not broken. */
const isBroken = (status: number) => status === 404 || status === 410 || status >= 500;
const shorten = (url: URL) => `${url.origin}${url.pathname}`.slice(0, 300);

/** Null means that the link could not be checked, which is not the same as broken. */
async function checkLinks(links: URL[], network?: Network): Promise<(number | null)[]> {
  const signal = AbortSignal.timeout(LINKS_TIMEOUT_MS);
  const statuses: (number | null)[] = links.map(() => null);
  let next = 0;
  const worker = async () => {
    while (next < links.length && !signal.aborted) {
      const index = next++;
      const ask = async (method: "HEAD" | "GET") =>
        (await safeFetch(links[index]!, { method, maxBytes: 0, signal, network })).status;
      try {
        const status = await ask("HEAD");
        // Some servers answer HEAD wrongly, so a bad answer is confirmed with GET.
        statuses[index] = status >= 400 ? await ask("GET") : status;
      } catch {
        statuses[index] = null;
      }
    }
  };
  await Promise.all(Array.from({ length: LINKS_AT_ONCE }, worker));
  return statuses;
}
