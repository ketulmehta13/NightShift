const REMOVED = "[removed]";

const rules: [RegExp, string][] = [
  // Sign-in details inside a URL.
  [/\b([a-z][a-z0-9+.-]*:\/\/)[^\s/@]+@/gi, `$1${REMOVED}@`],
  [/[\w.%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)+/gi, REMOVED],
  [/\b(bearer|basic)\s+[\w.~+/=-]+/gi, `$1 ${REMOVED}`],
  [/\beyJ[\w-]+\.[\w-]+(\.[\w-]*)?/g, REMOVED],
  [/\b(gh[pousr]_|github_pat_|sk-|sk_|pk_|rk_|xox[abprs]-|npg_|AIza|AKIA|ASIA)[\w-]{8,}/g, REMOVED],
  // Named secrets, such as token=abc or "password": "abc".
  [
    /(["']?[\w-]*(?:token|secret|passw(?:or)?d|pwd|api[_-]?key|access[_-]?key|session|cookie|authorization|signature)["']?\s*[:=]\s*)("[^"]*"|'[^']*'|[^\s&,;}]+)/gi,
    `$1${REMOVED}`,
  ],
  // Private, local and cloud-metadata addresses.
  [
    /\b(?:10|127)(?:\.\d{1,3}){3}\b|\b(?:192\.168|169\.254|172\.(?:1[6-9]|2\d|3[01])|100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7]))(?:\.\d{1,3}){2}\b/g,
    REMOVED,
  ],
  [/\blocalhost\b|\b[\w-]+(?:\.[\w-]+)*\.(?:local|internal|lan)\b/gi, REMOVED],
  [/\[?(?:::1\b|\bf[cd][0-9a-f]{2}:[0-9a-f:]+|\bfe80:[0-9a-f:]+)\]?/gi, REMOVED],
  // Long random strings with both letters and digits are probably keys.
  [/\b(?=\w*\d)(?=\w*[a-z])\w{32,}\b/gi, REMOVED],
];

export function sanitizeText(text: string): string {
  return rules.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);
}

/** Cleans every string inside a JSON value. */
export function sanitize<T>(value: T): T {
  if (typeof value === "string") return sanitizeText(value) as T;
  if (Array.isArray(value)) return value.map(sanitize) as T;
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, sanitize(item)])) as T;
  }
  return value;
}
