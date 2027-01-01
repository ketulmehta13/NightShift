import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { expect as baseExpect, type Page } from "@playwright/test";
import type { Group } from "@/lib/problems/describe-problem";
import type { Step } from "../worker/check/config";
import type { Project } from "./projects";

/** What was broken on purpose. The group is the label, and it follows the cause, not the symptom. */
export type Fault = { id: string; group: Group };

export const actionFaults: Fault[] = [
  { id: "server-error", group: "api_error" },
  { id: "request-refused", group: "api_error" },
  { id: "error-inside-ok", group: "api_error" },
  { id: "connection-dropped", group: "api_error" },
  { id: "session-lost", group: "login" },
  { id: "button-missing", group: "interface_error" },
  { id: "script-crash", group: "interface_error" },
  { id: "button-covered", group: "interface_error" },
  { id: "slow-answer", group: "slow_page" },
];
export const linkFaults: Fault[] = [
  { id: "link-404", group: "broken_link" },
  { id: "link-soft-404", group: "broken_link" },
  { id: "page-500", group: "page_down" },
  { id: "slow-page", group: "slow_page" },
  { id: "heading-missing", group: "interface_error" },
];
export const loginFaults: Fault[] = [
  { id: "login-refused", group: "login" },
  { id: "login-not-kept", group: "login" },
  { id: "login-500", group: "login" },
  { id: "login-button-dead", group: "interface_error" },
];
export const homeFaults: Fault[] = [
  { id: "home-503", group: "page_down" },
  { id: "home-dropped", group: "page_down" },
];

const TIMEOUT = 2_000;
const SLOW = 4_000;
const expect = baseExpect.configure({ timeout: TIMEOUT });
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Serves one project with one fault. `target` is the number of the action or link that is broken. */
export async function startFaultySite(project: Project, fault: Fault, target: number) {
  const { login } = project;
  const shell = (title: string, body: string) =>
    `<!doctype html><html lang="en"><head><title>${title}</title><link rel="icon" href="data:,"></head><body>${body}</body></html>`;

  const home = () => {
    const buttons = project.actions.map(([, button, method, api, done], index) => {
      const broken = index === target ? fault.id : "";
      if (broken === "button-missing") return "";
      const start = broken === "script-crash" ? "const list = undefined; list.push(1);" : "";
      return `<div style="position:relative"><button id="a${index}">${button}</button><output id="o${index}"></output>${
        broken === "button-covered" ? '<div class="banner" style="position:absolute;inset:0;background:#eee">New!</div>' : ""
      }</div><script>document.getElementById("a${index}").onclick = async () => {
        ${start}
        const show = (text) => { document.getElementById("o${index}").textContent = text; };
        try {
          const response = await fetch(${JSON.stringify(api)}, { method: ${JSON.stringify(method)} });
          const body = await response.text();
          show(response.ok && body === "ok" ? ${JSON.stringify(done)} : ${JSON.stringify(project.errorText)});
        } catch { show(${JSON.stringify(project.errorText)}); }
      };</script>`;
    });
    const links = project.links.map(([, link, path]) => `<a href="${path}">${link}</a>`);
    return shell(project.name, `<h1>${project.name}</h1><nav>${links.join(" ")}</nav>${buttons.join("")}`);
  };
  const loginPage = (message = "") =>
    shell(login.button, `<h1>${login.button}</h1><p>${message}</p><form method="post" action="${login.path}">
      <label>${login.field} <input name="user"></label>
      <button ${fault.id === "login-button-dead" ? 'type="button"' : ""}>${login.button}</button></form>`);

  const answer = async (request: IncomingMessage, response: ServerResponse) => {
    const send = (status: number, body: string) => response.writeHead(status, { "content-type": "text/html" }).end(body);
    const path = new URL(request.url!, "http://localhost").pathname;
    const isInside = request.headers.cookie?.includes("member=1");

    if (path === "/") {
      if (fault.id === "home-503") return send(503, "Service Unavailable");
      if (fault.id === "home-dropped") return request.socket.destroy();
      return send(200, home());
    }
    if (path === login.path) {
      if (request.method !== "POST") return send(200, loginPage());
      if (fault.id === "login-500") return send(500, project.errorBody);
      if (fault.id === "login-refused") return send(401, loginPage(project.errorText));
      const cookie = fault.id === "login-not-kept" ? "member=; Max-Age=0; Path=/" : "member=1; Path=/";
      return response.writeHead(303, { location: "/inside", "set-cookie": cookie }).end();
    }
    if (path === "/inside") {
      return isInside ? send(200, shell(login.inside, `<h1>${login.inside}</h1>`)) : response.writeHead(303, { location: login.path }).end();
    }
    const action = project.actions.findIndex(([, , , api]) => api.split("?")[0] === path);
    if (action >= 0) {
      if (action !== target) return send(200, "ok");
      if (fault.id === "server-error") return send(500 + (target % 2) * 2, project.errorBody);
      if (fault.id === "request-refused") return send([400, 422, 404][target]!, project.errorBody);
      if (fault.id === "error-inside-ok") return send(200, project.errorBody);
      if (fault.id === "connection-dropped") return request.socket.destroy();
      if (fault.id === "session-lost") return send(target % 2 ? 403 : 401, project.errorBody);
      if (fault.id === "slow-answer") await wait(SLOW);
      return send(200, "ok");
    }
    const link = project.links.findIndex(([, , address]) => address === path);
    if (link >= 0) {
      const title = project.links[link]![1];
      if (link === target) {
        if (fault.id === "link-404") return send(404, shell("Not found", "<h1>Not found</h1>"));
        if (fault.id === "link-soft-404") return send(200, shell("Page not found", "<h1>This page does not exist</h1>"));
        if (fault.id === "page-500") return send(500, project.errorBody);
        if (fault.id === "slow-page") await wait(SLOW);
        if (fault.id === "heading-missing") return send(200, shell(title, "<p></p>"));
      }
      return send(200, shell(title, `<h1>${title}</h1>`));
    }
    return send(404, "Not found");
  };
  const server = createServer((request, response) => void answer(request, response));
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    stop: () => {
      server.closeAllConnections();
      server.close();
    },
  };
}

/** The check a project owner would write for this part of the site. */
export function stepFor(project: Project, fault: Fault, target: number): Step {
  const { login } = project;
  if (actionFaults.includes(fault)) {
    const [name, button, , , done] = project.actions[target]!;
    return {
      name,
      run: async (page) => {
        await page.goto("/");
        await page.getByRole("button", { name: button, exact: true }).click({ timeout: TIMEOUT });
        await expect(page.getByText(done)).toBeVisible();
      },
    };
  }
  if (linkFaults.includes(fault)) {
    const [name, link] = project.links[target]!;
    return {
      name,
      run: async (page) => {
        await page.goto("/");
        await page.getByRole("link", { name: link, exact: true }).click({ timeout: TIMEOUT, noWaitAfter: true });
        await expect(page.getByRole("heading", { name: link })).toBeVisible();
      },
    };
  }
  if (loginFaults.includes(fault)) {
    return {
      name: login.step,
      run: async (page: Page) => {
        await page.goto(login.path);
        await page.getByLabel(login.field).fill("test-user", { timeout: TIMEOUT });
        await page.getByRole("button", { name: login.button }).click({ timeout: TIMEOUT });
        await expect(page.getByRole("heading", { name: login.inside, exact: true })).toBeVisible();
      },
    };
  }
  return {
    name: target === 0 ? "Open home" : `Open ${project.name}`,
    run: async (page) => {
      await page.goto("/");
      await expect(page.getByRole("heading", { name: project.name })).toBeVisible();
    },
  };
}
