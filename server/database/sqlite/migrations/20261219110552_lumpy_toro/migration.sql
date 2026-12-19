CREATE TABLE `item_catalog` (
	`league` text NOT NULL,
	`type` text NOT NULL,
	`id` text NOT NULL,
	`name` text NOT NULL,
	`image` text,
	`category` text,
	`base_type` text,
	`listing_count` integer,
	`updated_at` integer NOT NULL,
	CONSTRAINT `item_catalog_pk` PRIMARY KEY(`league`, `type`, `id`)
);
