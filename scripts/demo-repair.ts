import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { copyRepository } from "../worker/fix/workspace";

/** Plants a bug in a temporary copy of Demo Notes, then checks and repairs it. */
async function main() {
  const bug = process.argv[2] ?? "";
  const patch = path.resolve("demo-app/bugs", `${bug}.patch`);
  if (!/^[\w-]+$/.test(bug) || !existsSync(patch)) throw new Error("Name a bug from demo-app/bugs, such as save-note.");

  const { repo, remove } = await copyRepository(process.cwd());
  const git = (...args: string[]) => execFileSync("git", args, { cwd: repo, stdio: "pipe" });
  const tool = (file: string, ...args: string[]) =>
    execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", file, "--config", "nightshift.demo.config.ts", ...args], {
      stdio: "inherit",
    });
  const out = path.join(repo, "..", "output");
  try {
    git("apply", "--ignore-whitespace", patch);
    git("-c", "user.name=demo", "-c", "user.email=demo@demo.example", "commit", "-qam", "Plant a bug");
    const app = spawn(process.execPath, ["src/server.ts"], { cwd: path.join(repo, "demo-app"), stdio: "ignore" });
    try {
      await new Promise((resolve) => setTimeout(resolve, 2_000));
      tool("worker/check/main.ts", "--out", out);
    } finally {
      app.kill();
    }
    tool("worker/fix/main.ts", "--repo", repo, "--report", path.join(out, "report.json"), "--out", out);
  } finally {
    await remove();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
