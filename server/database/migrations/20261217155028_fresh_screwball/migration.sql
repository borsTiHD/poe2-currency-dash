CREATE TABLE `scheduler_diagnostics` (
	`task` text PRIMARY KEY,
	`started_at` integer NOT NULL,
	`finished_at` integer NOT NULL,
	`status` text NOT NULL,
	`details` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `snapshots` (
	`league` text NOT NULL,
	`type` text NOT NULL,
	`t` integer NOT NULL,
	`rates` text NOT NULL,
	`volumes` text,
	CONSTRAINT `snapshots_pk` PRIMARY KEY(`league`, `type`, `t`)
);
--> statement-breakpoint
CREATE TABLE `tracked_item_quotes` (
	`league` text NOT NULL,
	`profile_id` text NOT NULL,
	`updated_at` integer NOT NULL,
	`price` real NOT NULL,
	`listing_count` integer,
	`sample_count` integer,
	`total_matches` integer,
	CONSTRAINT `tracked_item_quotes_pk` PRIMARY KEY(`league`, `profile_id`)
);
--> statement-breakpoint
CREATE INDEX `idx_snapshots_lookup` ON `snapshots` (`league`,`type`,`t`);