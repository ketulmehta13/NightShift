const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
const time = new Intl.DateTimeFormat("en-GB", { timeStyle: "short", timeZone: "UTC" });

/** Always UTC, so the server and every visitor see the same text. */
export const formatDate = (value: Date) => date.format(value);
export const formatTime = (value: Date) => time.format(value);
