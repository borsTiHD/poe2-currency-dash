CREATE TABLE "ggg_exchange_hours" (
	"league" text,
	"hour" bigint,
	"pair_count" integer NOT NULL,
	"pairs" jsonb NOT NULL,
	CONSTRAINT "ggg_exchange_hours_pkey" PRIMARY KEY("league","hour")
);
--> statement-breakpoint
CREATE TABLE "ggg_exchange_items" (
	"idx" integer PRIMARY KEY,
	"metadata_id" text NOT NULL UNIQUE
);
