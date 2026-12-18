CREATE TABLE "alert_state" (
	"league" text,
	"rule_id" text,
	"active" boolean NOT NULL,
	"last_value" double precision,
	"last_checked_at" bigint NOT NULL,
	"last_triggered_at" bigint,
	"last_delivered_at" bigint,
	"last_error" text,
	CONSTRAINT "alert_state_pkey" PRIMARY KEY("league","rule_id")
);
