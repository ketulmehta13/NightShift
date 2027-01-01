import { readFile } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server } from "node:http";
import { addNote, countTags, deleteNote, exportNotes, getStatistics, listNotes, searchNotes, updateNote } from "./notes.ts";
import { renderAccount, renderHome, renderLogin, renderPlainPage } from "./pages.ts";
import { endSession, getEmail, isSessionValid, logIn, readSessionCookie } from "./session.ts";

const COOKIE = "HttpOnly; SameSite=Lax; Path=/";

export function createApp(): Server {
  return createServer(async (request, response) => {
    const send = (status: number, type: string, body: string) =>
      response.writeHead(status, { "content-type": type }).end(body);
    const html = (status: number, body: string) => send(status, "text/html", body);
    const json = (status: number, value: unknown) => send(status, "application/json", JSON.stringify(value));
    const go = (location: string, cookie: string) => response.writeHead(303, { location, "set-cookie": cookie }).end();

    try {
      const url = new URL(request.url ?? "/", "http://localhost");
      const route = `${request.method} ${url.pathname}`;
      const cookie = readSessionCookie(request.headers.cookie);

      if (route === "GET /") return html(200, renderHome());
      if (route === "GET /ui.js") {
        return send(200, "text/javascript", await readFile(new URL("./ui.js", import.meta.url), "utf8"));
      }
      if (route === "GET /login") return html(200, renderLogin());
      if (route === "POST /login") {
        const form = new URLSearchParams(await readBody(request));
        const session = logIn(form.get("email") ?? "", form.get("password") ?? "");
        return session
          ? go("/account", `session=${session}; ${COOKIE}`)
          : html(401, renderLogin("The email or password is wrong"));
      }
      if (route === "POST /logout") {
        if (cookie) endSession(cookie);
        return go("/login", `session=; Max-Age=0; ${COOKIE}`);
      }
      if (route === "GET /account") {
        if (!cookie || !isSessionValid(cookie)) return html(401, renderLogin("Log in to see your account"));
        return html(200, renderAccount(getEmail(cookie)));
      }

      if (route === "GET /api/notes") return json(200, await listNotes(Number(url.searchParams.get("page") ?? 1)));
      if (route === "GET /api/search") return json(200, await searchNotes(url.searchParams.get("q") ?? ""));
      if (route === "GET /api/tags") return json(200, await countTags());
      if (route === "GET /api/statistics") return json(200, await getStatistics());
      if (route === "GET /api/export") return send(200, "text/csv", await exportNotes());

      const id = /^\/api\/notes\/(\d+)$/.exec(url.pathname)?.[1];
      if (route === "POST /api/notes" || (id && request.method !== "GET")) {
        if (!isSessionValid(request.headers["x-session"]?.toString())) return json(401, { error: "The session has expired" });
        if (!id) {
          const note = await addNote(JSON.parse(await readBody(request)));
          return note ? json(201, note) : json(400, { error: "Write something first" });
        }
        if (request.method === "PATCH") {
          const note = await updateNote(Number(id), JSON.parse(await readBody(request)));
          return note ? json(200, note) : json(404, { error: "This note does not exist" });
        }
        if (request.method === "DELETE") {
          return (await deleteNote(Number(id))) ? json(200, {}) : json(404, { error: "This note does not exist" });
        }
      }

      const page = request.method === "GET" ? renderPlainPage(url.pathname) : null;
      return page ? html(200, page) : html(404, "<h1>Page not found</h1>");
    } catch (error) {
      console.error(error);
      return json(500, { error: "Something went wrong" });
    }
  });
}

async function readBody(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) body += chunk;
  return body;
}
