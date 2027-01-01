const LIFETIME_SECONDS = 60 * 60;

/** A toy token for the demo. It is not real security. */
export function createSession(now = Date.now()): string {
  return String(Math.floor(now / 1000) + LIFETIME_SECONDS);
}

export function isSessionValid(token: string | undefined, now = Date.now()): boolean {
  return Number(token) > now / 1000;
}
