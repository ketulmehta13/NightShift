import { z } from "zod";
import { proofSchema, pullRequestUrlSchema } from "./report";

/** The largest report the API reads. */
export const MAX_REPORT_BYTES = 256 * 1024;

const attemptSchema = z.strictObject({
  passed: z.boolean(),
  durationMs: z.number().int().min(0).max(600_000),
  /** HTTP status of the page itself. */
  status: z.number().int().min(100).max(599).nullable(),
  error: z.string().max(1000).nullable(),
  consoleErrors: z.array(z.string().max(500)).max(20),
  failedRequests: z
    .array(
      z.strictObject({
        method: z.string().max(10),
        url: z.string().max(500),
        reason: z.string().max(200),
      }),
    )
    .max(20),
});

const fixSchema = z
  .strictObject({
    step: z.string().trim().min(1).max(120),
    attempts: z.number().int().min(0).max(3),
    outcome: z.enum(["pull_request", "suggestion", "not_fixed"]),
    prUrl: pullRequestUrlSchema.max(300).nullable(),
    proof: proofSchema.strict().nullable(),
    summary: z.string().max(2000),
    diff: z.string().max(20_000).nullable(),
    tokens: z.number().int().min(0).max(10_000_000),
  })
  .refine((fix) => (fix.outcome === "pull_request") === (fix.prUrl !== null), "only a pull request has a link");

/** What the check job sends. The run ID is not here: it comes from the signed token. */
export const incomingReportSchema = z
  .strictObject({
    version: z.literal(1),
    status: z.enum(["completed", "failed"]),
    startedAt: z.iso.datetime(),
    finishedAt: z.iso.datetime(),
    checks: z
      .array(
        z.strictObject({
          step: z.string().trim().min(1).max(120),
          result: z.enum(["passed", "failed", "unstable"]),
          durationMs: z.number().int().min(0).max(600_000),
          attempts: z.array(attemptSchema).min(1).max(3),
        }),
      )
      .max(50),
    /** Added by the publish job when a fix was tried. */
    fixes: z.array(fixSchema).max(5).optional(),
  })
  .refine(
    (report) => new Set(report.checks.map((check) => check.step)).size === report.checks.length,
    "step names must be different",
  )
  .refine(
    ({ checks, fixes = [] }) =>
      new Set(fixes.map((fix) => fix.step)).size === fixes.length &&
      fixes.every((fix) => checks.some((check) => check.step === fix.step && check.result === "failed")),
    "each fix must belong to a different failed step",
  )
  .refine((report) => report.finishedAt >= report.startedAt, "finishedAt is before startedAt");

export type IncomingReport = z.infer<typeof incomingReportSchema>;
export type IncomingFix = z.infer<typeof fixSchema>;
export type CheckAttempt = z.infer<typeof attemptSchema>;
