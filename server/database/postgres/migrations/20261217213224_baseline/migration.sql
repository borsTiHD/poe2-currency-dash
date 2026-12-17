CREATE TABLE "scheduler_diagnostics" (
	"task" text PRIMARY KEY,
	"started_at" bigint NOT NULL,
	"finished_at" bigint NOT NULL,
	"status" text NOT NULL,
	"details" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "scheduler_retry_queue" (
	"task" text,
	"league" text,
	"query_key" text,
	"attempts" integer NOT NULL,
	"first_failed_at" bigint NOT NULL,
	"last_attempt_at" bigint NOT NULL,
	"next_retry_at" bigint NOT NULL,
	"expires_at" bigint NOT NULL,
	"last_error" text NOT NULL,
	CONSTRAINT "scheduler_retry_queue_pkey" PRIMARY KEY("task","league","query_key")
);
--> statement-breakpoint
CREATE TABLE "scheduler_timeline" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "scheduler_timeline_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"task" text NOT NULL,
	"run_at" bigint NOT NULL,
	"league" text NOT NULL,
	"query_key" text NOT NULL,
	"ok" boolean NOT NULL,
	"duration_ms" integer,
	"points" integer,
	"attempts" integer,
	"retried" boolean,
	"queued" boolean,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "snapshots" (
	"league" text,
	"type" text,
	"t" bigint,
	"rates" jsonb NOT NULL,
	"volumes" jsonb,
	CONSTRAINT "snapshots_pkey" PRIMARY KEY("league","type","t")
);
--> statement-breakpoint
CREATE TABLE "tracked_item_quotes" (
	"league" text,
	"profile_id" text,
	"updated_at" bigint NOT NULL,
	"price" double precision NOT NULL,
	"listing_count" integer,
	"sample_count" integer,
	"total_matches" integer,
	CONSTRAINT "tracked_item_quotes_pkey" PRIMARY KEY("league","profile_id")
);
--> statement-breakpoint
CREATE INDEX "idx_scheduler_retry_due" ON "scheduler_retry_queue" ("task","next_retry_at");--> statement-breakpoint
CREATE INDEX "idx_scheduler_timeline_item" ON "scheduler_timeline" ("task","league","query_key","run_at");--> statement-breakpoint
CREATE INDEX "idx_scheduler_timeline_run" ON "scheduler_timeline" ("run_at");