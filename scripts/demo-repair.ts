import { execFileSync } from "node:child_process";
import path from "node:path";
import { bugs } from "../eval/bugs";
import { copyDemo, startDemo } from "../eval/demo-copy";

/** Plants a bug in a temporary copy of Demo Notes, then checks and repairs it. */
async function main() {
  const bug = bugs.find((item) => item.id === process.argv[2]);
  if (!bug) throw new Error(`Name one of these bugs: ${bugs.map((item) => item.id).join(", ")}.`);

  const tool = (file: string, ...args: string[]) =>
    execFileSync(process.execPath, ["node_modules/tsx/dist/cli.mjs", file, "--config", "nightshift.demo.config.ts", ...args], {
      stdio: "inherit",
    });
  const copy = await copyDemo(bug);
  const out = path.join(copy.root, "output");
  try {
    const app = await startDemo(copy.app, 4100);
    try {
      tool("worker/check/main.ts", "--out", out);
    } finally {
      app.stop();
    }
    tool("worker/fix/main.ts", "--repo", copy.repo, "--report", path.join(out, "report.json"), "--out", out);
  } finally {
    await copy.remove();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
