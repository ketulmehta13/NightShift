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

/** How to build and test the project. All commands run in `directory`. */
export type FixConfig = {
  /** The project's folder inside the repository, or "." for the whole repository. */
  directory: string;
  install: string;
  /** Starts a local copy, which must answer at `url`. */
  start: string;
  url: string;
  /** Runs every existing test. */
  test: string;
  /** Runs one test file. "{file}" becomes its path inside `directory`. */
  testOne: string;
  /** Where the new test goes, inside `directory`. "{id}" becomes the problem's ID. */
  testPath: string;
  typecheck: string;
  /** Leave out if the project has no build step. */
  build?: string;
};

export type NightShiftConfig = {
  /** The live site. Steps can use paths such as "/about". */
  url: string;
  steps: Step[];
  /** Turns on fixing. Without it, problems are only reported. */
  fix?: FixConfig;
};

export function defineConfig(config: NightShiftConfig): NightShiftConfig {
  return config;
}
