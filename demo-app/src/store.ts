import { setTimeout as delay } from "node:timers/promises";

export type Note = { id: number; text: string; tags: string[]; isPinned: boolean; createdAt: number };

/** Every read takes as long as a small database query would. */
const READ_MS = 40;
const DAY = 24 * 60 * 60 * 1000;

const seeds: [string, string[], number][] = [
  ["Water the plants", ["home"], 0],
  ["Call the dentist", ["health"], 1],
  ["buy oat milk", ["shopping"], 1],
  ["Plan the summer trip", ["travel", "home"], 2],
  ["Read chapter four", ["books"], 3],
  ["Fix the bicycle light", ["home"], 4],
  ["apply for a library card", ["books"], 5],
  ["Send photos to Mira", [], 6],
  ["Renew the passport", ["travel"], 7],
  ["Try the lentil recipe", ["food"], 8],
  ["Clean the coffee machine, slowly", ["home"], 9],
  ["Book a table for six", ["food"], 10],
];
let notes: Note[] = seeds.map(([text, tags, daysAgo], index) => ({
  id: index + 1,
  text,
  tags,
  isPinned: false,
  createdAt: Date.now() - daysAgo * DAY,
}));
let nextId = notes.length + 1;

export async function readAll(): Promise<Note[]> {
  await delay(READ_MS);
  return structuredClone(notes);
}

export async function readOne(id: number): Promise<Note | undefined> {
  await delay(READ_MS);
  return structuredClone(notes.find((note) => note.id === id));
}

export async function insert(note: Omit<Note, "id">): Promise<Note> {
  const saved = { ...note, id: nextId++ };
  notes.push(saved);
  return structuredClone(saved);
}

export async function replaceAll(next: Note[]): Promise<void> {
  notes = next;
}
