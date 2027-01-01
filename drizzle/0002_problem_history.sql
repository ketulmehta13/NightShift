DROP INDEX "stories_problem_idx";--> statement-breakpoint
ALTER TABLE "stories" ALTER COLUMN "problem_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "checks" ADD COLUMN "problem_id" uuid;--> statement-breakpoint
ALTER TABLE "checks" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "problems" ADD COLUMN "fixed_run_id" uuid;--> statement-breakpoint
ALTER TABLE "checks" ADD CONSTRAINT "checks_problem_id_problems_id_fk" FOREIGN KEY ("problem_id") REFERENCES "public"."problems"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "problems" ADD CONSTRAINT "problems_fixed_run_id_runs_id_fk" FOREIGN KEY ("fixed_run_id") REFERENCES "public"."runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "checks_problem_idx" ON "checks" USING btree ("problem_id");--> statement-breakpoint
ALTER TABLE "stories" ADD CONSTRAINT "stories_problem_id_unique" UNIQUE("problem_id");