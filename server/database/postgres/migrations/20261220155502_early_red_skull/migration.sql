CREATE TABLE "ggg_exchange_item_days" (
	"league" text,
	"day" bigint,
	"idx" integer,
	"bytes" integer DEFAULT 0 NOT NULL,
	"partners" jsonb NOT NULL,
	CONSTRAINT "ggg_exchange_item_days_pkey" PRIMARY KEY("league","idx","day")
);
