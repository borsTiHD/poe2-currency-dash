CREATE TABLE "item_catalog" (
	"league" text,
	"type" text,
	"id" text,
	"name" text NOT NULL,
	"image" text,
	"category" text,
	"base_type" text,
	"listing_count" integer,
	"updated_at" bigint NOT NULL,
	CONSTRAINT "item_catalog_pkey" PRIMARY KEY("league","type","id")
);
