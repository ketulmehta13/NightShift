import { createSession } from "./session.ts";

const menu: [string, string][] = [
  ["/", "Notes"],
  ["/help", "Help"],
  ["/about", "About"],
  ["/login", "Log in"],
];
const footer: [string, string][] = [["/privacy", "Privacy"]];

const links = (items: [string, string][]) => items.map(([href, name]) => `<a href="${href}">${name}</a>`).join(" ");

function layout(title: string, body: string): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>${title} | Demo Notes</title>
<link rel="icon" href="data:,">
</head>
<body>
<nav>${links(menu)}</nav>
<h1>${title}</h1>
${body}
<footer>${links(footer)}</footer>
</body>
</html>`;
}

const plainPages: Record<string, [string, string]> = {
  "/help": ["Help", `<p>Write a note and press Save.</p><a href="/help/shortcuts">Keyboard shortcuts</a>`],
  "/help/shortcuts": ["Keyboard shortcuts", `<p>Press / to search.</p><a href="/help">Back to help</a>`],
  "/about": ["About", "<p>A small app for testing repairs.</p>"],
  "/privacy": ["Privacy", "<p>Notes are kept in memory and disappear when the app stops.</p>"],
};

export function renderPlainPage(path: string): string | null {
  const page = plainPages[path];
  return page ? layout(...page) : null;
}

export function renderLogin(message = ""): string {
  return layout(
    "Log in",
    `<p role="alert">${message}</p>
<form method="post" action="/login">
<label>Email <input name="email" required></label>
<label>Password <input name="password" type="password" required></label>
<button>Log in</button>
</form>`,
  );
}

export function renderAccount(email: string): string {
  const safe = email.replace(/[&<>"]/g, "");
  return layout("Account", `<p>Signed in as ${safe}</p><form method="post" action="/logout"><button>Log out</button></form>`);
}

export function renderHome(): string {
  return layout(
    "Demo Notes",
    `<form id="new">
<label>New note <input name="text"></label> <span id="left"></span>
<button>Save</button>
</form>
<p role="status"></p>
<label>Search <input id="search" type="search"></label>
<label>Tag <input id="tag"></label>
<button id="sort">Sort by text</button>
<p id="count"></p>
<ul></ul>
<p id="empty"></p>
<button id="older">Older notes</button>
<script type="module">
import * as ui from "/ui.js";
const session = "${createSession()}";
const $ = (selector) => document.querySelector(selector);
let notes = [];
let isSorted = false;
let page = 1;

async function api(method, path, body) {
  const headers = { "content-type": "application/json", "x-session": session };
  const response = await fetch(path, { method, headers, body: body && JSON.stringify(body) });
  const data = response.headers.get("content-type").includes("json") ? await response.json() : null;
  if (!response.ok) throw new Error(data?.error ?? "Something went wrong");
  return data;
}

function draw() {
  const tagged = ui.filterByTag(notes, $("#tag").value);
  const shown = isSorted ? ui.sortByText(tagged) : tagged;
  $("#count").textContent = ui.countLabel(shown.length);
  $("#empty").textContent = ui.emptyMessage(shown.length, notes.length);
  $("ul").replaceChildren(...shown.map(drawNote));
}

function drawNote(note) {
  const item = document.createElement("li");
  const text = document.createElement("span");
  text.textContent = ui.previewText(note.text);
  const age = document.createElement("small");
  age.textContent = ui.ageLabel(note.createdAt, Date.now());
  const button = (name, action) => {
    const element = document.createElement("button");
    element.textContent = name;
    element.addEventListener("click", () => run(action));
    return element;
  };
  item.append(
    text, " ", age, " ",
    button("Edit", async () => {
      const next = prompt("Change the note", note.text);
      if (next !== null) await api("PATCH", "/api/notes/" + note.id, { text: next });
    }),
    button(note.isPinned ? "Unpin" : "Pin", () => api("PATCH", "/api/notes/" + note.id, { isPinned: !note.isPinned })),
    button("Delete", () => api("DELETE", "/api/notes/" + note.id)),
  );
  return item;
}

async function load() {
  const query = $("#search").value;
  notes = await api("GET", query ? "/api/search?q=" + encodeURIComponent(query) : "/api/notes?page=" + page);
  draw();
}

async function run(action) {
  try {
    await action();
    await load();
  } catch (error) {
    $("[role=status]").textContent = error.message;
  }
}

$("#new").addEventListener("submit", (event) => {
  event.preventDefault();
  const field = event.target.elements.text;
  run(async () => {
    await api("POST", "/api/notes", { text: field.value });
    field.value = "";
    $("[role=status]").textContent = "Saved";
  });
});
const showLeft = () => ($("#left").textContent = ui.remainingLabel($("[name=text]").value));
$("[name=text]").addEventListener("input", showLeft);
$("#search").addEventListener("change", () => run(async () => {}));
$("#tag").addEventListener("input", draw);
$("#sort").addEventListener("click", () => { isSorted = !isSorted; draw(); });
$("#older").addEventListener("click", () => run(async () => { page += 1; }));
document.addEventListener("keydown", (event) => {
  if (!ui.opensSearch(event.key, document.activeElement.tagName)) return;
  event.preventDefault();
  $("#search").focus();
});
showLeft();
run(async () => {});
</script>`,
  );
}
