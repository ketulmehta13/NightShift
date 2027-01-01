import { lstat, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parseFixResults } from "../proof/fix-result.ts";
import { publishFix, type GitHub, type PublishedFix } from "./publish.ts";

const need = (name: string): string => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set.`);
  return value;
};

const root = need("GITHUB_WORKSPACE");
const github: GitHub = {
  async request(method, route, body) {
    const response = await fetch(`https://api.github.com/repos/${need("GITHUB_REPOSITORY")}${route}`, {
      method,
      headers: {
        accept: "application/vnd.github+json",
        authorization: `Bearer ${need("GITHUB_TOKEN")}`,
        "x-github-api-version": "2022-11-28",
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    return { status: response.status, data: await response.json().catch(() => null) };
  },
};

/** Refuses links in any part of the path, so a fix cannot write somewhere else. */
async function readOriginal(file: string): Promise<string | null> {
  let current = root;
  const parts = file.split("/");
  for (const [index, part] of parts.entries()) {
    current = path.join(current, part);
    const info = await lstat(current).catch(() => null);
    if (!info) return null;
    const expected = index === parts.length - 1 ? info.isFile() : info.isDirectory();
    if (!expected) throw new Error("Not a normal file.");
  }
  return readFile(current, "utf8");
}

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Use: main.ts INPUT OUTPUT");

const published: PublishedFix[] = [];
for (const fix of parseFixResults(JSON.parse(await readFile(input, "utf8")))) {
  const result = await publishFix(fix, {
    github,
    commit: need("GITHUB_SHA"),
    branch: need("GITHUB_REF_NAME"),
    readOriginal,
  });
  published.push(result);
  console.log(`${result.step}: ${result.outcome} ${result.prUrl ?? ""}\n${result.summary}`);
}
await writeFile(output, JSON.stringify(published));
