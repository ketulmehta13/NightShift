import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import type { Proof } from "@/lib/schemas/report";

export const runStatus = pgEnum("run_status", ["running", "completed", "failed"]);
export const checkResult = pgEnum("check_result", ["passed", "failed", "unstable"]);
export const problemGroup = pgEnum("problem_group", [
  "page_down",
  "api_error",
  "login",
  "broken_link",
  "interface_error",
  "slow_page",
  "accessibility",
  "other",
]);
export const severity = pgEnum("severity", ["low", "medium", "high"]);
export const problemStatus = pgEnum("problem_status", ["open", "fix_proposed", "fixed", "ignored"]);
export const fixOutcome = pgEnum("fix_outcome", ["pull_request", "suggestion", "not_fixed"]);

const at = (name: string) => timestamp(name, { withTimezone: true });

// Login tables, in the shape Better Auth expects.
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: at("created_at").notNull().defaultNow(),
  updatedAt: at("updated_at").notNull().defaultNow(),
});

const userId = () =>
  text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

export const sessions = pgTable(
  "sessions",
  {
    id: text("id").primaryKey(),
    token: text("token").notNull().unique(),
    userId: userId(),
    expiresAt: at("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: userId(),
    // Always empty: NightShift never uses GitHub on someone's behalf.
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: at("access_token_expires_at"),
    refreshTokenExpiresAt: at("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index("accounts_user_idx").on(t.userId)],
);

export const verifications = pgTable(
  "verifications",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: at("expires_at").notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
    updatedAt: at("updated_at").notNull().defaultNow(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

export const projects = pgTable(
  "projects",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // Empty for the sample and for NightShift's own site.
    ownerId: text("owner_id").references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    url: text("url").notNull(),
    // "owner/name" in lower case, as the owner typed it.
    repoName: text("repo_name"),
    // GitHub's numeric repository ID, kept as text. Set by the first signed report.
    repoId: text("repo_id").unique(),
    // Level 2 owners put this on their site or in their DNS records, only to make reports public.
    verifyCode: uuid("verify_code").notNull().defaultRandom(),
    // Reports are accepted only from this branch.
    branch: text("branch").notNull().default("main"),
    level: integer("level").notNull().default(1),
    verifiedAt: at("verified_at"),
    isPublic: boolean("is_public").notNull().default(false),
    isSample: boolean("is_sample").notNull().default(false),
  },
  (t) => [
    index("projects_owner_idx").on(t.ownerId),
    check("projects_level_range", sql`${t.level} between 1 and 3`),
  ],
);

export const runs = pgTable(
  "runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    // Unique, so the same report is never stored twice. Empty for Level 2 runs.
    githubRunId: text("github_run_id").unique(),
    startedAt: at("started_at").notNull(),
    finishedAt: at("finished_at"),
    status: runStatus("status").notNull(),
  },
  (t) => [index("runs_project_started_idx").on(t.projectId, t.startedAt)],
);

export const checks = pgTable(
  "checks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    // The problem behind a failed check. This is how one problem spans many nights.
    problemId: uuid("problem_id").references(() => problems.id, { onDelete: "set null" }),
    // Keeps the order of the steps in the config file.
    position: integer("position").notNull().default(0),
    step: text("step").notNull(),
    result: checkResult("result").notNull(),
    attempts: integer("attempts").notNull().default(1),
    durationMs: integer("duration_ms"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index("checks_run_idx").on(t.runId), index("checks_problem_idx").on(t.problemId)],
);

export const problems = pgTable(
  "problems",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    projectId: uuid("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    fingerprint: text("fingerprint").notNull(),
    group: problemGroup("group").notNull(),
    severity: severity("severity").notNull(),
    firstSeen: at("first_seen").notNull(),
    lastSeen: at("last_seen").notNull(),
    status: problemStatus("status").notNull().default("open"),
    // The run in which the problem was first seen to be gone.
    fixedRunId: uuid("fixed_run_id").references(() => runs.id, { onDelete: "set null" }),
  },
  (t) => [uniqueIndex("problems_project_fingerprint_idx").on(t.projectId, t.fingerprint)],
);

export const fixes = pgTable(
  "fixes",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    problemId: uuid("problem_id")
      .notNull()
      .references(() => problems.id, { onDelete: "cascade" }),
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    attempts: integer("attempts").notNull(),
    outcome: fixOutcome("outcome").notNull(),
    prUrl: text("pr_url"),
    proof: jsonb("proof").$type<Proof>(),
    // Private to the owner: what was tried, and the change itself.
    summary: text("summary"),
    diff: text("diff"),
    tokens: integer("tokens"),
  },
  (t) => [uniqueIndex("fixes_run_problem_idx").on(t.runId, t.problemId)],
);

export const stories = pgTable(
  "stories",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // The run that first found the problem.
    runId: uuid("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    // One story per problem, however many nights it lasts.
    problemId: uuid("problem_id")
      .notNull()
      .unique()
      .references(() => problems.id, { onDelete: "cascade" }),
    headline: text("headline").notNull(),
    privateText: text("private_text").notNull(),
    // A story is public only when it has both a public text and a publish date.
    publicText: text("public_text"),
    publishedAt: at("published_at"),
  },
  (t) => [index("stories_run_idx").on(t.runId)],
);

export const quickChecks = pgTable(
  "quick_checks",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    urlHost: text("url_host").notNull(),
    result: jsonb("result").$type<Record<string, unknown>>().notNull(),
    createdAt: at("created_at").notNull().defaultNow(),
  },
  (t) => [index("quick_checks_host_created_idx").on(t.urlHost, t.createdAt)],
);

/** Daily limits. Keys are hashes, so no visitor address is stored. */
export const dailyCounts = pgTable("daily_counts", {
  key: text("key").primaryKey(),
  day: date("day").notNull(),
  count: integer("count").notNull(),
});
