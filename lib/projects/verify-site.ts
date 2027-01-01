import { resolveTxt } from "node:dns/promises";
import { safeFetch, type Network } from "@/lib/quick-check/safe-fetch";

export const PROOF_PATH = "/.well-known/nightshift.txt";
export const proofRecord = (host: string) => `_nightshift.${host}`;
export const proofText = (code: string) => `nightshift-verify=${code}`;

type Lookup = { network?: Network; readTxt?: (name: string) => Promise<string[][]> };

/** True when the code is in a file on the site or in the site's DNS records. */
export async function provesOwnership(siteUrl: string, code: string, { network, readTxt = resolveTxt }: Lookup = {}): Promise<boolean> {
  const site = new URL(siteUrl);
  const expected = proofText(code);
  const [records, file] = await Promise.all([
    readTxt(proofRecord(site.hostname)).catch(() => []),
    safeFetch(new URL(PROOF_PATH, site), { maxBytes: 1024, signal: AbortSignal.timeout(10_000), network }).catch(() => null),
  ]);
  if (records.some((parts) => parts.join("").trim() === expected)) return true;
  // A redirect to another site would prove that site, not this one.
  return file !== null && file.status === 200 && file.url.hostname === site.hostname && file.body?.trim() === expected;
}
