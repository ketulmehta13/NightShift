export const MAX_ATTEMPTS = 3;
export const MAX_MINUTES = 15;
export const MAX_TOKENS = 200_000;
/** Each problem can use the whole limit above, so only a few are tried each night. */
export const MAX_PROBLEMS = 2;

/** Stops the agent with a reason the report can show. */
export class StopError extends Error {}
