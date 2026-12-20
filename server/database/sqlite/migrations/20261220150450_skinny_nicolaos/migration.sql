CREATE TABLE `ggg_exchange_hours` (
	`league` text NOT NULL,
	`hour` integer NOT NULL,
	`pair_count` integer NOT NULL,
	`pairs` text NOT NULL,
	CONSTRAINT `ggg_exchange_hours_pk` PRIMARY KEY(`league`, `hour`)
);
--> statement-breakpoint
CREATE TABLE `ggg_exchange_items` (
	`idx` integer PRIMARY KEY,
	`metadata_id` text NOT NULL UNIQUE
);
