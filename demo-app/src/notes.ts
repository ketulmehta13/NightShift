export type Note = { id: number; text: string; tags: string[] };
export type NewNote = { text: string; tags?: string[] };

const notes: Note[] = [];

export function listNotes(): Note[] {
  return [...notes];
}

export function addNote(input: NewNote): Note {
  const note = {
    id: notes.length + 1,
    text: input.text.trim(),
    tags: (input.tags ?? []).map((tag) => tag.toLowerCase()),
  };
  notes.push(note);
  return note;
}
