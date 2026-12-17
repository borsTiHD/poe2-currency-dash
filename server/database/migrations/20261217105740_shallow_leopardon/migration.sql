CREATE TABLE `tracked_base_quotes` (
	`league` text NOT NULL,
	`profile_id` text NOT NULL,
	`updated_at` integer NOT NULL,
	`price` real NOT NULL,
	`listing_count` integer,
	`sample_count` integer,
	`total_matches` integer,
	CONSTRAINT `tracked_base_quotes_pk` PRIMARY KEY(`league`, `profile_id`)
);
