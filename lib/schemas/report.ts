import { z } from "zod";

export const proofSchema = z.object({
  testFailedBefore: z.boolean(),
  testPassedAfter: z.boolean(),
  existingTestsPass: z.boolean(),
  filesChanged: z.number().int().nonnegative(),
  linesChanged: z.number().int().nonnegative(),
});
export type Proof = z.infer<typeof proofSchema>;

/** Only real GitHub pull request links may be shown as links. */
export const pullRequestUrlSchema = z
  .string()
  .regex(/^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+$/);

/** A story as one visitor may see it. Only the owner gets the last part. */
export const publicStorySchema = z.object({
  id: z.uuid(),
  headline: z.string().min(1),
  text: z.string().min(1),
  group: z.enum([
    "page_down",
    "api_error",
    "login",
    "broken_link",
    "interface_error",
    "slow_page",
    "accessibility",
    "other",
  ]),
  status: z.enum(["open", "fix_proposed", "fixed", "ignored"]),
  firstSeen: z.date(),
  lastSeen: z.date(),
  timesSeen: z.number().int().nonnegative(),
  fixedRunId: z.uuid().nullable(),
  fix: z
    .object({
      attempts: z.number().int().nonnegative(),
      outcome: z.enum(["pull_request", "suggestion", "not_fixed"]),
      prUrl: pullRequestUrlSchema.nullable(),
      proof: proofSchema.nullable(),
    })
    .nullable(),
  ownerOnly: z
    .object({ isPublished: z.boolean(), summary: z.string().nullable(), diff: z.string().nullable() })
    .nullable(),
});
export type PublicStory = z.infer<typeof publicStorySchema>;

/** Everything a visitor may see of one night. Raw check details are left out. */
export const publicReportSchema = z.object({
  runId: z.uuid(),
  projectId: z.uuid(),
  projectName: z.string().min(1),
  isSample: z.boolean(),
  status: z.enum(["running", "completed", "failed"]),
  startedAt: z.date(),
  finishedAt: z.date().nullable(),
  checks: z.array(
    z.object({
      id: z.uuid(),
      step: z.string(),
      result: z.enum(["passed", "failed", "unstable"]),
      attempts: z.number().int().positive(),
      durationMs: z.number().int().nonnegative().nullable(),
    }),
  ),
  stories: z.array(publicStorySchema),
});
export type PublicReport = z.infer<typeof publicReportSchema>;
