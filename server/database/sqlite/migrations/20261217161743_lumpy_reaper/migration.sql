CREATE TABLE `scheduler_timeline` (
	`id` integer PRIMARY KEY AUTOINCREMENT,
	`task` text NOT NULL,
	`run_at` integer NOT NULL,
	`league` text NOT NULL,
	`query_key` text NOT NULL,
	`ok` integer NOT NULL,
	`duration_ms` integer,
	`points` integer,
	`attempts` integer,
	`retried` integer,
	`queued` integer,
	`error` text
);
--> statement-breakpoint
CREATE INDEX `idx_scheduler_timeline_item` ON `scheduler_timeline` (`task`,`league`,`query_key`,`run_at`);--> statement-breakpoint
CREATE INDEX `idx_scheduler_timeline_run` ON `scheduler_timeline` (`run_at`);