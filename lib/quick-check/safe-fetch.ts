import { lookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { brotliDecompressSync, gunzipSync, inflateSync } from "node:zlib";
import { siteConfig } from "@/lib/site-config";
import { isPublicAddress } from "./addresses";

const MAX_REDIRECTS = 5;
export const USER_AGENT = `${siteConfig.name}QuickCheck/1.0 (+${siteConfig.url}/check)`;

export type RefusalReason = "address" | "private" | "not_found" | "redirects" | "timeout" | "unreachable";

const messages: Record<RefusalReason, string> = {
  address: "Use a normal website address that starts with http:// or https://.",
  private: "This address is not on the public internet, so it cannot be checked.",
  not_found: "No website was found at this address.",
  redirects: "The site redirects too many times.",
  timeout: "The site took too long to answer.",
  unreachable: "The site did not answer.",
};

/** The message is safe to show to a visitor. */
export class RefusedError extends Error {
  constructor(readonly reason: RefusalReason) {
    super(messages[reason]);
  }
}

/** How names become addresses. Only tests replace this. */
export type Network = {
  resolve: (host: string) => Promise<string[]>;
  isAllowed: (address: string) => boolean;
  isPortAllowed: (port: string) => boolean;
};
export const publicNetwork: Network = {
  resolve: async (host) => (await lookup(host, { all: true })).map(({ address }) => address),
  isAllowed: isPublicAddress,
  // An empty port means the normal one: 80 for http and 443 for https.
  isPortAllowed: (port) => port === "" || port === "80" || port === "443",
};

export type FetchedPage = {
  status: number;
  url: URL;
  contentType: string;
  /** Null when only the headers were asked for, or the body could not be read. */
  body: string | null;
  isCutShort: boolean;
  redirects: number;
};
type Options = { method?: "GET" | "HEAD"; maxBytes: number; signal: AbortSignal; network?: Network };

/** Fetches a page that a visitor named. Every redirect goes through the same checks. */
export async function safeFetch(start: URL, options: Options): Promise<FetchedPage> {
  let url = start;
  for (let redirects = 0; redirects <= MAX_REDIRECTS; redirects++) {
    const address = await checkAddress(url, options);
    const response = await requestOnce(url, address, options);
    if (!response.location) return { ...response.page, url, redirects };
    try {
      url = new URL(response.location, url);
    } catch {
      throw new RefusedError("address");
    }
  }
  throw new RefusedError("redirects");
}

/** Returns the one address that the request must connect to. */
async function checkAddress(url: URL, { network = publicNetwork, signal }: Options): Promise<string> {
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new RefusedError("address");
  if (url.username || url.password || !network.isPortAllowed(url.port)) throw new RefusedError("address");

  const host = url.hostname.replace(/^\[|\]$/g, "");
  let addresses: string[];
  if (isIP(host)) addresses = [host];
  else {
    try {
      addresses = await Promise.race([network.resolve(host), rejectOnAbort(signal)]);
    } catch {
      throw new RefusedError(signal.aborted ? "timeout" : "not_found");
    }
  }
  if (addresses.length === 0) throw new RefusedError("not_found");
  // One private address is enough to refuse, because a site could mix them on purpose.
  if (!addresses.every(network.isAllowed)) throw new RefusedError("private");
  // IPv4 first, because not every host can reach IPv6.
  return addresses.find((address) => isIP(address) === 4) ?? addresses[0]!;
}

type Once = { location: string | null; page: Omit<FetchedPage, "url" | "redirects"> };

function requestOnce(url: URL, address: string, { method = "GET", maxBytes, signal }: Options): Promise<Once> {
  // The name is not looked up again, so it cannot change after the check.
  const pinned: LookupFunction = (_host, options, callback) => {
    const family = isIP(address);
    if (options.all) callback(null, [{ address, family }]);
    else callback(null, address, family);
  };
  return new Promise((resolve, reject) => {
    const fail = () => reject(new RefusedError(signal.aborted ? "timeout" : "unreachable"));
    if (signal.aborted) return fail();
    const request = (url.protocol === "https:" ? https : http).request(
      url,
      {
        method,
        agent: false,
        lookup: pinned,
        signal,
        headers: { "user-agent": USER_AGENT, accept: "text/html,*/*;q=0.5", "accept-encoding": "identity" },
      },
      (response) => {
        const status = response.statusCode ?? 0;
        const contentType = response.headers["content-type"] ?? "";
        const isRedirect = [301, 302, 303, 307, 308].includes(status) && response.headers.location;
        const done = (body: string | null, isCutShort = false) => {
          resolve({
            location: isRedirect ? response.headers.location! : null,
            page: { status, contentType, body, isCutShort },
          });
          response.destroy();
        };
        response.on("error", fail);
        if (isRedirect || method === "HEAD" || maxBytes === 0) return done(null);

        const chunks: Buffer[] = [];
        let size = 0;
        response.on("data", (chunk: Buffer) => {
          chunks.push(chunk);
          size += chunk.length;
          if (size >= maxBytes) done(decode(Buffer.concat(chunks), response.headers["content-encoding"], maxBytes), true);
        });
        response.on("end", () => done(decode(Buffer.concat(chunks), response.headers["content-encoding"], maxBytes)));
      },
    );
    request.on("error", fail);
    request.end();
  });
}

/** Some servers compress anyway. The limit also holds for the unpacked size. */
function decode(body: Buffer, encoding: string | undefined, maxBytes: number): string | null {
  const options = { maxOutputLength: maxBytes * 4 };
  try {
    if (!encoding || encoding === "identity") return body.toString("utf8");
    if (encoding === "gzip") return gunzipSync(body, options).toString("utf8");
    if (encoding === "br") return brotliDecompressSync(body, options).toString("utf8");
    if (encoding === "deflate") return inflateSync(body, options).toString("utf8");
  } catch {
    // Damaged, cut short or too large.
  }
  return null;
}

function rejectOnAbort(signal: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    if (signal.aborted) reject(new Error("timeout"));
    signal.addEventListener("abort", () => reject(new Error("timeout")), { once: true });
  });
}
