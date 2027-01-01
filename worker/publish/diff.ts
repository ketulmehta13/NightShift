import type { FileChange } from "../proof/rules.ts";

const MAX_LENGTH = 20_000;
const CONTEXT = 2;

/** A short diff for people to read. It is not meant to be applied by a tool. */
export function createDiff(changes: FileChange[]): string {
  const text = changes
    .map(({ path, before, after }) => [`--- ${path}${before === null ? " (new)" : ""}`, ...diffLines(before ?? "", after)].join("\n"))
    .join("\n\n");
  return text.length > MAX_LENGTH ? `${text.slice(0, MAX_LENGTH - 20)}\n(cut short)` : text;
}

function diffLines(before: string, after: string): string[] {
  const a = split(before);
  const b = split(after);
  if (a.length * b.length > 4_000_000) return ["(too large to show)"];
  // common[i][j] is the length of the longest common part of a[i..] and b[j..].
  const common = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      common[i]![j] = a[i] === b[j] ? common[i + 1]![j + 1]! + 1 : Math.max(common[i + 1]![j]!, common[i]![j + 1]!);
    }
  }
  const lines: string[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push(`  ${a[i++]}`);
      j++;
    } else if (i < a.length && (j >= b.length || common[i + 1]![j]! >= common[i]![j + 1]!)) {
      lines.push(`- ${a[i++]}`);
    } else {
      lines.push(`+ ${b[j++]}`);
    }
  }
  return keepChanges(lines);
}

/** Hides unchanged lines that are far from a change. */
function keepChanges(lines: string[]): string[] {
  const near = lines.map((_, index) => lines.slice(Math.max(0, index - CONTEXT), index + CONTEXT + 1).some((line) => !line.startsWith("  ")));
  return lines.flatMap((line, index) => (near[index] ? [line] : near[index - 1] || index === 0 ? ["  …"] : []));
}

const split = (text: string) => (text === "" ? [] : text.replace(/\r\n/g, "\n").replace(/\n$/, "").split("\n"));
