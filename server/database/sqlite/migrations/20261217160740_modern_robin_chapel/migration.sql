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
CREATE INDEX `idx_scheduler_retry_due` ON `scheduler_retry_queue` (`task`,`next_retry_at`);