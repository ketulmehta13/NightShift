const LIFETIME_SECONDS = 60 * 60;
const accounts = new Map([["demo@notes.example", "demo-password"]]);
const ended = new Set<string>();

/** A toy token for the demo. It is not real security. */
export function createSession(email = "guest", now = Date.now()): string {
  return `${Math.floor(now / 1000) + LIFETIME_SECONDS}.${Math.random().toString(36).slice(2)}.${email}`;
}

export function isSessionValid(token: string | undefined, now = Date.now()): boolean {
  if (!token || ended.has(token)) return false;
  return Number(token.split(".")[0]) > now / 1000;
}

export function endSession(token: string): void {
  ended.add(token);
}

export function getEmail(token: string): string {
  return token.split(".").slice(2).join(".");
}

/** Returns a new session, or null for a wrong email or password. */
export function logIn(email: string, password: string): string | null {
  const known = email.trim().toLowerCase();
  return accounts.get(known) === password ? createSession(known) : null;
}

/** Finds the session among all cookies of the browser. */
export function readSessionCookie(header: string | undefined): string | undefined {
  const cookies = (header ?? "").split(";").map((cookie) => cookie.trim());
  return cookies.find((cookie) => cookie.startsWith("session="))?.slice("session=".length);
}
