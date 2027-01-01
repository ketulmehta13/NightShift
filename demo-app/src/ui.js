// Runs in the browser. It has no page code, so tests can import it too.

export const MAX_LENGTH = 120;

/** @typedef {{ id: number, text: string, tags: string[], isPinned: boolean, createdAt: number }} Note */

/** @param {string} text */
export function remainingLabel(text) {
  return `${MAX_LENGTH - text.length} characters left`;
}

/** @param {number} count */
export function countLabel(count) {
  return count === 1 ? "1 note" : `${count} notes`;
}

/** @param {Note[]} notes @param {string} tag */
export function filterByTag(notes, tag) {
  const wanted = tag.trim().replace(/^#/, "").toLowerCase();
  return wanted === "" ? notes : notes.filter((note) => note.tags.includes(wanted));
}

/** @param {Note[]} notes */
export function sortByText(notes) {
  return [...notes].sort((a, b) => a.text.localeCompare(b.text, "en", { sensitivity: "base" }));
}

/** @param {number} createdAt @param {number} now */
export function ageLabel(createdAt, now) {
  const days = Math.floor((now - createdAt) / (24 * 60 * 60 * 1000));
  if (days <= 0) return "today";
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** @param {number} shown @param {number} total */
export function emptyMessage(shown, total) {
  if (shown > 0) return "";
  return total > 0 ? "No note has this tag" : "No notes yet";
}

/** The "/" key jumps to the search, except while someone types. @param {string} key @param {string} focusedTag */
export function opensSearch(key, focusedTag) {
  return key === "/" && focusedTag !== "INPUT";
}

/** @param {string} text */
export function previewText(text) {
  return text.length > 40 ? `${text.slice(0, 39).trimEnd()}…` : text;
}
