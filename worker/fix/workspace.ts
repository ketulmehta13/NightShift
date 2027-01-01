import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { isSafePath } from "../proof/rules";

export type CommandResult = { ok: boolean; output: string };

/** A copy of the repository in which its own code may run. Paths start at the repository root. */
export interface Workspace {
  listFiles(): Promise<string[]>;
  read(file: string): Promise<string>;
  write(file: string, content: string): Promise<void>;
  /** Undoes every change except installed packages. */
  reset(): Promise<void>;
  run(command: string, directory: string): Promise<CommandResult>;
  /** Starts a local copy, runs the failed step against it, then stops it. */
  runStep(step: string): Promise<CommandResult>;
}

type Settings = {
  /** The copy that may be changed. */
  repo: string;
  /** NightShift's own files and packages. */
  tools: string;
  configFile: string;
  start: { command: string; directory: string; url: string };
  /** On GitHub, a locked-down user that cannot read the agent's memory or environment. */
  user?: string;
};

const COMMAND_TIMEOUT_MS = 5 * 60_000;
const START_TIMEOUT_MS = 60_000;
const MAX_OUTPUT = 200_000;

// Only these reach repository code. Keys and tokens are never on the list.
const SAFE_VARIABLES = [
  "PATH", "Path", "HOME", "USERPROFILE", "TEMP", "TMP", "TMPDIR", "LANG", "SystemRoot", "ComSpec", "PATHEXT",
  "APPDATA", "LOCALAPPDATA", "ProgramFiles", "PLAYWRIGHT_BROWSERS_PATH",
];

export function safeEnvironment(env: NodeJS.ProcessEnv): Record<string, string> {
  const safe: Record<string, string> = { CI: "1" };
  for (const name of SAFE_VARIABLES) if (env[name]) safe[name] = env[name];
  return safe;
}

export class CommandWorkspace implements Workspace {
  constructor(private readonly settings: Settings) {}

  async listFiles(): Promise<string[]> {
    const { ok, output } = await this.exec(["git", "ls-files"], this.settings.repo);
    if (!ok) throw new Error("Could not list the files of the repository.");
    return output.split("\n").map((line) => line.trim()).filter(isSafePath);
  }

  async read(file: string): Promise<string> {
    const target = this.resolve(file);
    if (!this.settings.user) return readFile(target, "utf8");
    // Reading as the locked-down user means a link cannot reach private files.
    const { ok, output } = await this.exec(["cat", "--", target], "/", { limit: 1_000_000 });
    if (!ok) throw new Error(`Could not read ${file}.`);
    return output;
  }

  async write(file: string, content: string): Promise<void> {
    const target = this.resolve(file);
    if (!this.settings.user) {
      await mkdir(path.dirname(target), { recursive: true });
      await writeFile(target, content);
      return;
    }
    const made = await this.exec(["mkdir", "-p", "--", path.posix.dirname(target)], "/");
    const wrote = await this.exec(["tee", "--", target], "/", { input: content });
    if (!made.ok || !wrote.ok) throw new Error(`Could not write ${file}.`);
  }

  async reset(): Promise<void> {
    const restored = await this.exec(["git", "checkout", "-q", "--", "."], this.settings.repo);
    const cleaned = await this.exec(["git", "clean", "-fdq"], this.settings.repo);
    if (!restored.ok || !cleaned.ok) throw new Error("Could not reset the working copy.");
  }

  run(command: string, directory: string): Promise<CommandResult> {
    return this.exec(command, path.join(this.settings.repo, directory));
  }

  async runStep(step: string): Promise<CommandResult> {
    const { start, tools, configFile } = this.settings;
    const app = this.start(start.command, path.join(this.settings.repo, start.directory));
    try {
      await waitFor(start.url, app.child);
      const check = ["node", "node_modules/tsx/dist/cli.mjs", "worker/check/main.ts"];
      const out = path.join(this.settings.repo, "nightshift-output");
      const args = [...check, "--config", configFile, "--step", step, "--url", start.url, "--out", out];
      const { ok, output } = await this.exec(args, tools);
      if (!ok) return { ok: false, output };
      const report = JSON.parse(await this.read("nightshift-output/report.json")) as {
        checks: { result: string; attempts: { error: string | null }[] }[];
      };
      const [result] = report.checks;
      return {
        ok: result?.result === "passed",
        output: result?.attempts.map((attempt) => attempt.error).find(Boolean) ?? "",
      };
    } catch (error) {
      return { ok: false, output: `${error instanceof Error ? error.message : error}\n${app.output()}` };
    } finally {
      await this.stop(app.child);
    }
  }

  private resolve(file: string): string {
    if (!isSafePath(file)) throw new Error(`The path ${JSON.stringify(file)} is not allowed.`);
    return path.join(this.settings.repo, file);
  }

  private start(command: string | string[], directory: string) {
    const { user } = this.settings;
    let child: ChildProcess;
    if (user) {
      const env = safeEnvironment({ ...process.env, HOME: `/home/${user}`, TMPDIR: "" });
      const argv = typeof command === "string" ? ["bash", "-c", command] : command;
      const assignments = Object.entries(env).map(([name, value]) => `${name}=${value}`);
      const script = 'cd "$0" && exec "$@"';
      child = spawn("sudo", ["-n", "-u", user, "env", "-i", ...assignments, "bash", "-c", script, directory, ...argv], {
        cwd: "/",
        env: { PATH: process.env.PATH ?? "" } as unknown as NodeJS.ProcessEnv,
      });
    } else {
      const options = {
        cwd: directory,
        env: safeEnvironment(process.env) as unknown as NodeJS.ProcessEnv,
        detached: process.platform !== "win32",
        windowsHide: true,
      };
      child =
        typeof command === "string"
          ? spawn(command, { ...options, shell: true })
          : spawn(command[0]!, command.slice(1), options);
    }
    let text = "";
    const collect = (chunk: Buffer) => {
      // Keeps the end, where test runners print their errors.
      text = (text + chunk.toString()).slice(-1_000_000);
    };
    child.stdout?.on("data", collect);
    child.stderr?.on("data", collect);
    child.on("error", (error) => collect(Buffer.from(error.message)));
    return { child, output: () => text };
  }

  private async exec(
    command: string | string[],
    directory: string,
    { input, limit = MAX_OUTPUT }: { input?: string; limit?: number } = {},
  ): Promise<CommandResult> {
    const { child, output } = this.start(command, directory);
    child.stdin?.on("error", () => undefined);
    child.stdin?.end(input ?? "");
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      void this.stop(child);
    }, COMMAND_TIMEOUT_MS);
    const code = await new Promise<number | null>((resolve) => {
      child.on("close", resolve);
      child.on("error", () => resolve(null));
    });
    clearTimeout(timer);
    return { ok: code === 0 && !timedOut, output: (timedOut ? `${output()}\nStopped: too slow.` : output()).slice(-limit) };
  }

  private async stop(child: ChildProcess): Promise<void> {
    const closed = new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) resolve();
      else child.on("close", () => resolve());
    });
    try {
      // npm starts the app as a child of its own, so the whole group must stop.
      if (this.settings.user) execFileSync("sudo", ["-n", "pkill", "-KILL", "-u", this.settings.user]);
      else if (process.platform === "win32") execFileSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
      else process.kill(-child.pid!, "SIGKILL");
    } catch {
      // It had already stopped.
    }
    await Promise.race([closed, new Promise((resolve) => setTimeout(resolve, 5_000))]);
  }
}

async function waitFor(url: string, child: ChildProcess): Promise<void> {
  const end = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < end) {
    if (child.exitCode !== null) throw new Error("The local copy stopped while starting.");
    try {
      await fetch(url, { signal: AbortSignal.timeout(2_000) });
      return;
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 250));
    }
  }
  throw new Error("The local copy did not start in time.");
}

/** For running on a developer's computer: copies the last commit to a temporary folder. */
export async function copyRepository(source: string, ref = "HEAD"): Promise<{ repo: string; remove: () => Promise<void> }> {
  const root = await mkdtemp(path.join(tmpdir(), "nightshift-"));
  const repo = path.join(root, "repo");
  const git = (args: string[], cwd: string) => execFileSync("git", args, { cwd, stdio: "pipe" });
  git(["clone", "-q", "--no-hardlinks", "-c", "core.autocrlf=false", source, repo], source);
  const commit = git(["rev-parse", ref], source).toString().trim();
  git(["checkout", "-q", "--detach", commit], repo);
  return { repo, remove: () => rm(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }) };
}
