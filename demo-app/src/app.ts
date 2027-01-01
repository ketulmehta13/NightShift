import { createServer, type IncomingMessage, type Server } from "node:http";
import { addNote, listNotes } from "./notes.ts";
import { renderPage } from "./page.ts";
import { isSessionValid } from "./session.ts";

export function createApp(): Server {
  return createServer(async (request, response) => {
    const send = (status: number, type: string, body: string) =>
      response.writeHead(status, { "content-type": type }).end(body);
    const json = (status: number, value: unknown) => send(status, "application/json", JSON.stringify(value));
    try {
      const route = `${request.method} ${request.url}`;
      if (route === "GET /") return send(200, "text/html", renderPage());
      if (route === "GET /api/notes") return json(200, listNotes());
      if (route === "POST /api/notes") {
        if (!isSessionValid(request.headers["x-session"]?.toString())) throw new Error("The session has expired");
        return json(201, addNote(JSON.parse(await readBody(request))));
      }
      return json(404, { error: "Not found" });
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
