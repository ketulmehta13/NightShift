import path from "node:path";
import { pathToFileURL } from "node:url";
import type { NightShiftConfig } from "./config";

export async function loadConfig(file: string): Promise<NightShiftConfig> {
  const loaded = (await import(pathToFileURL(path.resolve(file)).href)) as { default: NightShiftConfig };
  return loaded.default;
}
