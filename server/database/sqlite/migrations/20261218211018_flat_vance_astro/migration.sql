CREATE TABLE `alert_state` (
	`league` text NOT NULL,
	`rule_id` text NOT NULL,
	`active` integer NOT NULL,
	`last_value` real,
	`last_checked_at` integer NOT NULL,
	`last_triggered_at` integer,
	`last_delivered_at` integer,
	`last_error` text,
	CONSTRAINT `alert_state_pk` PRIMARY KEY(`league`, `rule_id`)
);
