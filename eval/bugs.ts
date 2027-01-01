export type BugKind = "api" | "interface" | "login" | "link" | "slow";
export type Bug = {
  id: string;
  kind: BugKind;
  /** Development bugs may be used to improve the crew. Test bugs are only for the final score. */
  split: "development" | "test";
  file: string;
  find: string;
  replace: string;
};

const bug = (split: Bug["split"], kind: BugKind, id: string, file: string, find: string, replace: string): Bug => ({
  id, kind, split, file: `src/${file}`, find, replace,
});

/** Thirty faults for Demo Notes, one at a time: 10 API, 8 interface, 5 login, 4 broken links, 3 slow pages. */
export const bugs: Bug[] = [
  bug("development", "api", "save-note", "notes.ts", "(input.tags ?? [])", "input.tags!"),
  bug("development", "api", "search-case", "notes.ts", "note.text.toLowerCase().includes(word)", "note.text.includes(word)"),
  bug("development", "api", "tag-count", "notes.ts", "(counts[tag] ?? 0) + 1", "counts[tag]! + 1"),
  bug("test", "api", "edit-note", "notes.ts", "change.text?.trim() ?? note.text", "note.text ?? change.text?.trim()"),
  bug("test", "api", "delete-note", "notes.ts", "note.id !== id);", "note.id === id);"),
  bug("test", "api", "pin-note", "notes.ts", "Number(b.isPinned) - Number(a.isPinned)", "Number(a.isPinned) - Number(b.isPinned)"),
  bug("test", "api", "export", "notes.ts", `\`"\${text.replaceAll('"', '""')}"\``, "text"),
  bug("test", "api", "empty-note", "notes.ts", `if (text === "") return null;`, `if (input.text === "") throw new Error("No text");`),
  bug("test", "api", "second-page", "notes.ts", "(page - 1) * PAGE_SIZE", "page * PAGE_SIZE - 1"),
  bug("test", "api", "statistics", "notes.ts", "sum + length, 0)", "length, 0)"),

  bug("development", "interface", "characters-left", "ui.js", "MAX_LENGTH - text.length", "text.length - MAX_LENGTH"),
  bug("development", "interface", "tag-filter", "ui.js", `.replace(/^#/, "")`, ""),
  bug("development", "interface", "note-count", "ui.js", "count === 1 ?", "count <= 0 ?"),
  bug("test", "interface", "sort", "ui.js", `a.text.localeCompare(b.text, "en", { sensitivity: "base" })`, "(a.text < b.text ? -1 : 1)"),
  bug("test", "interface", "age", "ui.js", "24 * 60 * 60 * 1000", "24 * 60 * 1000"),
  bug("test", "interface", "empty-message", "ui.js", "total > 0 ?", "total < 0 ?"),
  bug("test", "interface", "shortcut", "ui.js", `focusedTag !== "INPUT"`, `focusedTag === "INPUT"`),
  bug("test", "interface", "preview", "ui.js", "text.slice(0, 39).trimEnd()", "text.slice(39).trimEnd()"),

  bug("development", "login", "login", "session.ts", "> now / 1000;", "> now;"),
  bug("test", "login", "email-case", "session.ts", "email.trim().toLowerCase()", "email"),
  bug("test", "login", "cookies", "session.ts", `cookies.find((cookie) => cookie.startsWith("session="))`, `cookies.slice(0, 1).find((cookie) => cookie.startsWith("session="))`),
  bug("test", "login", "log-out", "session.ts", "ended.add(token);", "ended.delete(token);"),
  bug("development", "login", "account-name", "session.ts", `split(".").slice(2)`, `split(".").slice(1)`),

  bug("development", "link", "help-link", "pages.ts", `["/help", "Help"]`, `["/halp", "Help"]`),
  bug("test", "link", "about-link", "pages.ts", `["/about", "About"]`, `["/about-us", "About"]`),
  bug("test", "link", "privacy-link", "pages.ts", `["/privacy", "Privacy"]]`, `["/privacy.html", "Privacy"]]`),
  bug("test", "link", "shortcuts-link", "pages.ts", `href="/help/shortcuts"`, `href="shortcuts"`),

  bug(
    "development", "slow", "slow-list", "notes.ts",
    "  const notes = await readAll();\n  notes.sort(",
    "  const notes: Note[] = [];\n  for (const { id } of await readAll()) notes.push((await readOne(id))!);\n  notes.sort(",
  ),
  bug(
    "test", "slow", "slow-search", "notes.ts",
    "  const notes = await readAll();\n  return notes.filter(",
    "  const notes: Note[] = [];\n  for (const { id } of await readAll()) notes.push((await readOne(id))!);\n  return notes.filter(",
  ),
  bug(
    "test", "slow", "slow-statistics", "notes.ts",
    "  const lengths = (await readAll()).map((note) => note.text.split(/\\s+/).length);",
    "  const lengths: number[] = [];\n  for (const { id } of await readAll()) lengths.push((await readOne(id))!.text.split(/\\s+/).length);",
  ),
];

/** Plants a bug in the text of its file. Throws if the place is not found exactly once. */
export function plant({ id, find, replace, file }: Bug, source: string): string {
  const text = source.replace(/\r\n/g, "\n");
  if (text.split(find).length !== 2) throw new Error(`The place for ${id} was not found once in ${file}.`);
  const planted = text.replace(find, () => replace);
  return replace.includes("readOne(") ? planted.replace("import { insert, readAll,", "import { insert, readAll, readOne,") : planted;
}
