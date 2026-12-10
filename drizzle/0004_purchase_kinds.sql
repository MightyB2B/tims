CREATE TABLE `tool` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`brand` text,
	`serial` text,
	`notes` text,
	`quantity` integer DEFAULT 1 NOT NULL,
	`cost_cents` integer DEFAULT 0 NOT NULL,
	`acquired_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`purchase_line_id` integer,
	`location_id` integer,
	`cover_photo_id` text,
	`retired_at` integer,
	`created_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`purchase_line_id`) REFERENCES `purchase_line`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`location_id`) REFERENCES `location`(`id`) ON UPDATE no action ON DELETE set null,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tool_code_uq` ON `tool` (`code`);--> statement-breakpoint
CREATE INDEX `tool_purchase_line_idx` ON `tool` (`purchase_line_id`);--> statement-breakpoint
ALTER TABLE `item` ADD `repair_part` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `photo` ADD `tool_id` integer REFERENCES tool(id);--> statement-breakpoint
CREATE INDEX `photo_tool_idx` ON `photo` (`tool_id`);--> statement-breakpoint
ALTER TABLE `purchase_line` ADD `kind` text DEFAULT 'stock' NOT NULL;