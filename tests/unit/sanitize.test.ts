import { describe, expect, it } from "vitest";
import { sanitize, sanitizeText } from "@/lib/reports/sanitize";

describe("sanitizeText", () => {
  it.each([
    ["an email", "mail ana.b+1@mail.example.com now", "ana.b"],
    ["a bearer token", "Authorization: Bearer abc.def-123", "abc.def"],
    ["a JWT", "got eyJhbGciOi.eyJzdWIi.c2ln here", "eyJ"],
    ["a GitHub token", "ghp_abcdefghij1234567890", "ghp_"],
    ["a URL password", "postgresql://user:hunter2@db.example.com/x", "hunter2"],
    ["a query secret", "https://x.example/?api_key=zzz9&page=2", "zzz9"],
    ["a JSON secret", '{"password": "open sesame"}', "sesame"],
    ["a 10.x address", "connect 10.1.2.3:80", "10.1.2.3"],
    ["a 172.16 address", "connect 172.20.0.5", "172.20"],
    ["the metadata address", "http://169.254.169.254/latest", "169.254"],
    ["localhost", "http://localhost:3000/a", "localhost"],
    ["an internal host", "http://db.prod.internal/a", "db.prod"],
    ["a private IPv6 address", "http://[fd12:3456::1]/a", "fd12"],
    ["a long random key", "key 0123456789abcdef0123456789abcdef end", "0123456789abcdef"],
  ])("removes %s", (_, text, secret) => {
    const result = sanitizeText(text);
    expect(result).toContain("[removed]");
    expect(result).not.toContain(secret);
  });

  it("keeps ordinary error text", () => {
    for (const text of [
      "POST https://demo.example/api/notes returned status 500.",
      "Timed out after 15000 ms waiting for the Save button",
      "Version 172.15.0.1 and 8.8.8.8",
    ]) {
      expect(sanitizeText(text)).toBe(text);
    }
  });
});

it("cleans nested values and keeps the shape", () => {
  expect(sanitize({ a: ["x@y.example", 1, null], b: { c: true } })).toEqual({
    a: ["[removed]", 1, null],
    b: { c: true },
  });
});
