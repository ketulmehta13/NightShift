import { parse, type HTMLElement } from "node-html-parser";

export type PageFacts = {
  hasTitle: boolean;
  hasLanguage: boolean;
  fieldsWithoutLabel: number;
  imagesWithoutText: number;
  buttonsWithoutName: number;
  /** Pages of the same site, without repeats. */
  links: URL[];
};

const notFields = new Set(["hidden", "submit", "button", "reset", "image"]);
/** A link that may change something is never opened. */
const risky = /log-?out|sign-?out|delete|remove|unsubscribe|cancel|add-to-cart/i;

/** Reads the HTML as it was sent. Parts that JavaScript adds later are not seen. */
export function inspectPage(html: string, pageUrl: URL): PageFacts {
  const root = parse(html, { comment: false, blockTextElements: { script: false, style: false, noscript: false } });
  const text = (element: HTMLElement | null) => element?.text.trim() ?? "";
  const has = (element: HTMLElement, name: string) => (element.getAttribute(name) ?? "").trim() !== "";
  const named = (element: HTMLElement) => has(element, "aria-label") || has(element, "aria-labelledby") || has(element, "title");
  const imageHasText = (element: HTMLElement) => element.querySelectorAll("img").some((image) => has(image, "alt"));

  const labelled = new Set(root.querySelectorAll("label[for]").filter((label) => text(label)).map((label) => label.getAttribute("for")));
  const fields = root.querySelectorAll("input, select, textarea").filter((field) => !notFields.has((field.getAttribute("type") ?? "").toLowerCase()));

  return {
    hasTitle: text(root.querySelector("title")) !== "",
    hasLanguage: has(root.querySelector("html") ?? root, "lang"),
    fieldsWithoutLabel: fields.filter((field) => {
      const label = field.closest("label");
      return !named(field) && !labelled.has(field.getAttribute("id")) && !(label && text(label));
    }).length,
    // An empty alt is correct for a decorative image, so only a missing one counts.
    imagesWithoutText: root
      .querySelectorAll("img")
      .filter((image) => !image.hasAttribute("alt") && !named(image) && image.getAttribute("role") !== "presentation" && image.getAttribute("aria-hidden") !== "true").length,
    buttonsWithoutName: root
      .querySelectorAll("button")
      .filter((button) => !named(button) && !text(button) && !imageHasText(button) && !button.querySelector("svg title, svg[aria-label]")).length,
    links: findLinks(root, pageUrl),
  };
}

function findLinks(root: HTMLElement, pageUrl: URL): URL[] {
  const links = new Map<string, URL>();
  for (const anchor of root.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href") ?? "";
    let url: URL;
    try {
      url = new URL(href, pageUrl);
    } catch {
      continue;
    }
    url.hash = "";
    if (url.origin !== pageUrl.origin || url.href === pageUrl.href || risky.test(url.href)) continue;
    links.set(url.href, url);
  }
  return [...links.values()];
}
