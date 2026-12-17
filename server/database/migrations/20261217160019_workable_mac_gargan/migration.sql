CREATE TABLE `scheduler_diagnostics` (
	`task` text PRIMARY KEY,
	`started_at` integer NOT NULL,
	`finished_at` integer NOT NULL,
	`status` text NOT NULL,
	`details` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `scheduler_retry_queue` (
	`task` text NOT NULL,
	`league` text NOT NULL,
	`query_key` text NOT NULL,
	`attempts` integer NOT NULL,
	`first_failed_at` integer NOT NULL,
	`last_attempt_at` integer NOT NULL,
	`next_retry_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	`last_error` text NOT NULL,
	CONSTRAINT `scheduler_retry_queue_pk` PRIMARY KEY(`task`, `league`, `query_key`)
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
CREATE INDEX `idx_scheduler_retry_due` ON `scheduler_retry_queue` (`task`,`next_retry_at`);--> statement-breakpoint
CREATE INDEX `idx_snapshots_lookup` ON `snapshots` (`league`,`type`,`t`);