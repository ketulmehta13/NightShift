import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { bugs, plant } from "@/eval/bugs";

it("plants thirty bugs, split as planned, each in exactly one place", () => {
  const count = (test: (bug: (typeof bugs)[number]) => boolean) => bugs.filter(test).length;
  expect(new Set(bugs.map((bug) => bug.id)).size).toBe(30);
  expect(["api", "interface", "login", "link", "slow"].map((kind) => count((bug) => bug.kind === kind))).toEqual([10, 8, 5, 4, 3]);
  expect([count((bug) => bug.split === "development"), count((bug) => bug.split === "test")]).toEqual([10, 20]);
  for (const bug of bugs) {
    const source = readFileSync(`demo-app/${bug.file}`, "utf8");
    expect(plant(bug, source)).not.toBe(source);
  }
});
