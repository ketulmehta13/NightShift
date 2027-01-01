import { insert, readAll, replaceAll, type Note } from "./store.ts";

export type NewNote = { text: string; tags?: string[] };
export const PAGE_SIZE = 10;

/** Pinned notes come first, then the newest. */
export async function listNotes(page = 1): Promise<Note[]> {
  const notes = await readAll();
  notes.sort((a, b) => Number(b.isPinned) - Number(a.isPinned) || b.createdAt - a.createdAt);
  const start = (page - 1) * PAGE_SIZE;
  return notes.slice(start, start + PAGE_SIZE);
}

/** Returns null when the note has no text. */
export async function addNote(input: NewNote): Promise<Note | null> {
  const text = input.text.trim();
  if (text === "") return null;
  const tags = (input.tags ?? []).map((tag) => tag.toLowerCase());
  return insert({ text, tags, isPinned: false, createdAt: Date.now() });
}

/** Finds notes that contain every word, in any case. */
export async function searchNotes(query: string): Promise<Note[]> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const notes = await readAll();
  return notes.filter((note) => words.every((word) => note.text.toLowerCase().includes(word)));
}

/** Changes the text, the pin or both. Returns null when there is no such note. */
export async function updateNote(id: number, change: { text?: string; isPinned?: boolean }): Promise<Note | null> {
  const notes = await readAll();
  const note = notes.find((item) => item.id === id);
  if (!note) return null;
  note.text = change.text?.trim() ?? note.text;
  note.isPinned = change.isPinned ?? note.isPinned;
  await replaceAll(notes);
  return note;
}

export async function deleteNote(id: number): Promise<boolean> {
  const notes = await readAll();
  const kept = notes.filter((note) => note.id !== id);
  await replaceAll(kept);
  return kept.length < notes.length;
}

export async function countTags(): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};
  for (const tag of (await readAll()).flatMap((note) => note.tags)) counts[tag] = (counts[tag] ?? 0) + 1;
  return counts;
}

/** One line per note. Quotes inside a text are doubled, as in any CSV file. */
export async function exportNotes(): Promise<string> {
  const quote = (text: string) => `"${text.replaceAll('"', '""')}"`;
  const lines = (await readAll()).map((note) => [note.id, quote(note.text), quote(note.tags.join(" "))].join(","));
  return ["id,text,tags", ...lines].join("\n");
}

export async function getStatistics(): Promise<{ notes: number; words: number; longest: number }> {
  const lengths = (await readAll()).map((note) => note.text.split(/\s+/).length);
  return {
    notes: lengths.length,
    words: lengths.reduce((sum, length) => sum + length, 0),
    longest: Math.max(0, ...lengths),
  };
}
