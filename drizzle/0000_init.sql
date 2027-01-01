CREATE TYPE "public"."check_result" AS ENUM('passed', 'failed', 'unstable');--> statement-breakpoint
CREATE TYPE "public"."fix_outcome" AS ENUM('pull_request', 'suggestion', 'not_fixed');--> statement-breakpoint
CREATE TYPE "public"."problem_group" AS ENUM('page_down', 'api_error', 'login', 'broken_link', 'interface_error', 'slow_page', 'accessibility', 'other');--> statement-breakpoint
CREATE TYPE "public"."problem_status" AS ENUM('open', 'fix_proposed', 'fixed', 'ignored');--> statement-breakpoint
CREATE TYPE "public"."run_status" AS ENUM('running', 'completed', 'failed');--> statement-breakpoint
CREATE TYPE "public"."severity" AS ENUM('low', 'medium', 'high');--> statement-breakpoint
CREATE TABLE "checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"step" text NOT NULL,
	"result" "check_result" NOT NULL,
	"attempts" integer DEFAULT 1 NOT NULL,
	"duration_ms" integer,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "fixes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"problem_id" uuid NOT NULL,
	"run_id" uuid NOT NULL,
	"attempts" integer NOT NULL,
	"outcome" "fix_outcome" NOT NULL,
	"pr_url" text,
	"proof" jsonb
);
--> statement-breakpoint
CREATE TABLE "problems" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"fingerprint" text NOT NULL,
	"group" "problem_group" NOT NULL,
	"severity" "severity" NOT NULL,
	"first_seen" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	"status" "problem_status" DEFAULT 'open' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "projects" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" text,
	"name" text NOT NULL,
	"url" text NOT NULL,
	"repo_id" text,
	"level" integer DEFAULT 1 NOT NULL,
	"verified_at" timestamp with time zone,
	"is_public" boolean DEFAULT false NOT NULL,
	"is_sample" boolean DEFAULT false NOT NULL,
	CONSTRAINT "projects_repo_id_unique" UNIQUE("repo_id"),
	CONSTRAINT "projects_level_range" CHECK ("projects"."level" between 1 and 3)
);
--> statement-breakpoint
CREATE TABLE "quick_checks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"url_host" text NOT NULL,
	"result" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"project_id" uuid NOT NULL,
	"github_run_id" text,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"status" "run_status" NOT NULL,
	CONSTRAINT "runs_github_run_id_unique" UNIQUE("github_run_id")
);
--> statement-breakpoint
CREATE TABLE "stories" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"problem_id" uuid,
	"headline" text NOT NULL,
	"private_text" text NOT NULL,
	"public_text" text,
	"published_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "checks" ADD CONSTRAINT "checks_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixes" ADD CONSTRAINT "fixes_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixes" ADD CONSTRAINT "fixes_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problems" ADD CONSTRAINT "problems_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "runs" ADD CONSTRAINT "runs_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_run_id_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."runs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checks_run_idx" ON "checks" USING btree ("run_id");--> statement-breakpoint
CREATE UNIQUE INDEX "fixes_run_problem_idx" ON "fixes" USING btree ("run_id","problem_id");--> statement-breakpoint
CREATE UNIQUE INDEX "problems_project_fingerprint_idx" ON "problems" USING btree ("project_id","fingerprint");--> statement-breakpoint
CREATE INDEX "projects_owner_idx" ON "projects" USING btree ("owner_id");--> statement-breakpoint
CREATE INDEX "quick_checks_host_created_idx" ON "quick_checks" USING btree ("url_host","created_at");--> statement-breakpoint
CREATE INDEX "runs_project_started_idx" ON "runs" USING btree ("project_id","started_at");--> statement-breakpoint
CREATE INDEX "stories_run_idx" ON "stories" USING btree ("run_id");--> statement-breakpoint
CREATE INDEX "stories_problem_idx" ON "stories" USING btree ("problem_id");