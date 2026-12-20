CREATE TABLE `ggg_exchange_item_days` (
	`league` text NOT NULL,
	`day` integer NOT NULL,
	`idx` integer NOT NULL,
	`bytes` integer DEFAULT 0 NOT NULL,
	`partners` text NOT NULL,
	CONSTRAINT `ggg_exchange_item_days_pk` PRIMARY KEY(`league`, `idx`, `day`)
);
