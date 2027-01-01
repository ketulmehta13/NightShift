import { createSession } from "./session.ts";

export function renderPage(): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Demo Notes</title>
<link rel="icon" href="data:,">
</head>
<body>
<h1>Demo Notes</h1>
<form>
<label>New note <input name="text" required></label>
<button>Save</button>
</form>
<p role="status"></p>
<ul></ul>
<script>
const session = "${createSession()}";
const status = document.querySelector("[role=status]");
document.querySelector("form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const text = event.target.elements.text.value;
  const response = await fetch("/api/notes", {
    method: "POST",
    headers: { "content-type": "application/json", "x-session": session },
    body: JSON.stringify({ text }),
  });
  status.textContent = response.ok ? "Saved" : "The note was not saved";
  if (!response.ok) return;
  const item = document.createElement("li");
  item.textContent = (await response.json()).text;
  document.querySelector("ul").append(item);
});
</script>
</body>
</html>`;
}
