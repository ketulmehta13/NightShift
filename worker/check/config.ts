import type { Page } from "@playwright/test";

export type Step = {
  /** Shown in the report, for example "Open home". */
  name: string;
  /**
   * Does what a visitor would do, and throws if it does not work. Each attempt
   * starts in a fresh browser session, so a step must not rely on earlier ones.
   * It must be safe to repeat: no real messages, payments or deleted data.
   */
  run: (page: Page) => Promise<void>;
};

export type NightShiftConfig = {
  /** The live site. Steps can use paths such as "/about". */
  url: string;
  steps: Step[];
};

export function defineConfig(config: NightShiftConfig): NightShiftConfig {
  return config;
}
