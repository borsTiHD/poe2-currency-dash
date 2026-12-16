CREATE TABLE `snapshots` (
	`league` text NOT NULL,
	`type` text NOT NULL,
	`t` integer NOT NULL,
	`rates` text NOT NULL,
	CONSTRAINT `snapshots_pk` PRIMARY KEY(`league`, `type`, `t`)
);
--> statement-breakpoint
CREATE INDEX `idx_snapshots_lookup` ON `snapshots` (`league`,`type`,`t`);