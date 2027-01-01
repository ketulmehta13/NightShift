import { execFileSync, spawn } from "node:child_process";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { safeEnvironment } from "../worker/fix/workspace";
import { plant, type Bug } from "./bugs";

/** Copies Demo Notes to a temporary repository, with one bug planted or none. */
export async function copyDemo(bug?: Bug) {
  const root = await mkdtemp(path.join(tmpdir(), "nightshift-demo-"));
  const repo = path.join(root, "repo");
  const app = path.join(repo, "demo-app");
  await cp("demo-app", app, { recursive: true, filter: (source) => path.basename(source) !== "node_modules" });
  if (bug) {
    const file = path.join(app, bug.file);
    await writeFile(file, plant(bug, await readFile(file, "utf8")));
  }
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "pipe" });
  await writeFile(path.join(repo, ".gitignore"), "node_modules\nnightshift-output\n");
  git("init", "-q");
  git("-c", "core.autocrlf=false", "add", ".");
  git("-c", "user.name=demo", "-c", "user.email=demo@demo.example", "commit", "-qm", "Demo Notes");
  return { root, repo, app, remove: () => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) };
}

/** The demo app never gets a key or a token. */
const environment = (extra: Record<string, string> = {}) =>
  ({ ...safeEnvironment(process.env), ...extra }) as unknown as NodeJS.ProcessEnv;

export async function startDemo(app: string, port: number) {
  const child = spawn(process.execPath, ["src/server.ts"], {
    cwd: app,
    env: environment({ PORT: String(port) }),
    stdio: "ignore",
    windowsHide: true,
  });
  const url = `http://127.0.0.1:${port}`;
  for (let tries = 0; tries < 100; tries++) {
    if (child.exitCode !== null) throw new Error(`Demo Notes stopped while starting on port ${port}.`);
    try {
      await fetch(url);
      return { url, stop: () => void child.kill() };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 200));
    }
  }
  child.kill();
  throw new Error("Demo Notes did not start.");
}

export async function passesTests(app: string, file: string): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["--test", file], { cwd: app, env: environment(), stdio: "ignore", windowsHide: true });
    child.on("error", reject);
    child.on("close", (code) => resolve(code === 0));
  });
}

/** The fixing agent never sees these tests, so they are copied in only after it has finished. */
export async function passesHiddenTests(app: string): Promise<boolean> {
  const file = path.join(app, "test/hidden.test.ts");
  await cp("eval/hidden/app.test.ts", file);
  try {
    return await passesTests(app, "test/hidden.test.ts");
  } finally {
    await rm(file);
  }
}
