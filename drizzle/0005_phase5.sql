CREATE TABLE `budget_target` (
	`bucket` text PRIMARY KEY NOT NULL,
	`monthly_cents` integer NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `customer` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL,
	`name` text NOT NULL,
	`phone` text,
	`phone_digits` text,
	`email` text,
	`address` text,
	`contact_pref` text DEFAULT 'phone' NOT NULL,
	`notes` text,
	`anonymized_at` integer,
	`created_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `customer_code_uq` ON `customer` (`code`);--> statement-breakpoint
CREATE INDEX `customer_phone_idx` ON `customer` (`phone_digits`);--> statement-breakpoint
CREATE INDEX `customer_name_idx` ON `customer` (`name`);--> statement-breakpoint
CREATE TABLE `device` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`customer_id` integer NOT NULL,
	`kind` text DEFAULT 'phone' NOT NULL,
	`brand` text,
	`model` text NOT NULL,
	`serial` text,
	`imei` text,
	`color` text,
	`notes` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customer`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `device_customer_idx` ON `device` (`customer_id`);--> statement-breakpoint
CREATE INDEX `device_serial_idx` ON `device` (`serial`);--> statement-breakpoint
CREATE INDEX `device_imei_idx` ON `device` (`imei`);--> statement-breakpoint
CREATE TABLE `expense` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`spent_at` integer NOT NULL,
	`vendor` text NOT NULL,
	`description` text,
	`category` text DEFAULT 'other' NOT NULL,
	`amount_cents` integer NOT NULL,
	`method` text DEFAULT 'card' NOT NULL,
	`notes` text,
	`created_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `expense_spent_idx` ON `expense` (`spent_at`);--> statement-breakpoint
CREATE INDEX `expense_category_idx` ON `expense` (`category`);--> statement-breakpoint
CREATE TABLE `repair_ticket` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`code` text NOT NULL,
	`customer_id` integer NOT NULL,
	`device_id` integer NOT NULL,
	`status` text DEFAULT 'checked_in' NOT NULL,
	`issue` text NOT NULL,
	`condition` text,
	`accessories` text,
	`customer_unlocks` integer DEFAULT true NOT NULL,
	`estimate_cents` integer,
	`labour_cents` integer DEFAULT 0 NOT NULL,
	`promised_at` integer,
	`warranty_days` integer DEFAULT 30 NOT NULL,
	`resolution` text,
	`ready_at` integer,
	`closed_at` integer,
	`created_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`customer_id`) REFERENCES `customer`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`device_id`) REFERENCES `device`(`id`) ON UPDATE no action ON DELETE restrict,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `ticket_code_uq` ON `repair_ticket` (`code`);--> statement-breakpoint
CREATE INDEX `ticket_customer_idx` ON `repair_ticket` (`customer_id`);--> statement-breakpoint
CREATE INDEX `ticket_device_idx` ON `repair_ticket` (`device_id`);--> statement-breakpoint
CREATE INDEX `ticket_status_idx` ON `repair_ticket` (`status`);--> statement-breakpoint
CREATE TABLE `setting` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
CREATE TABLE `ticket_event` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ticket_id` integer NOT NULL,
	`type` text NOT NULL,
	`message` text NOT NULL,
	`user_id` text,
	`at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`ticket_id`) REFERENCES `repair_ticket`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ticket_event_ticket_idx` ON `ticket_event` (`ticket_id`);--> statement-breakpoint
CREATE TABLE `ticket_part` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ticket_id` integer NOT NULL,
	`item_id` integer,
	`description` text NOT NULL,
	`cost_cents` integer DEFAULT 0 NOT NULL,
	`price_cents` integer DEFAULT 0 NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`ticket_id`) REFERENCES `repair_ticket`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `item`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ticket_part_ticket_idx` ON `ticket_part` (`ticket_id`);--> statement-breakpoint
CREATE INDEX `ticket_part_item_idx` ON `ticket_part` (`item_id`);--> statement-breakpoint
CREATE TABLE `ticket_payment` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`ticket_id` integer NOT NULL,
	`kind` text NOT NULL,
	`method` text DEFAULT 'card' NOT NULL,
	`amount_cents` integer NOT NULL,
	`at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`user_id` text,
	FOREIGN KEY (`ticket_id`) REFERENCES `repair_ticket`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `ticket_payment_ticket_idx` ON `ticket_payment` (`ticket_id`);--> statement-breakpoint
CREATE INDEX `ticket_payment_at_idx` ON `ticket_payment` (`at`);--> statement-breakpoint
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
ALTER TABLE `photo` ADD `tool_id` integer REFERENCES tool(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `photo` ADD `ticket_id` integer REFERENCES repair_ticket(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `photo` ADD `expense_id` integer REFERENCES expense(id) ON DELETE cascade;--> statement-breakpoint
CREATE INDEX `photo_tool_idx` ON `photo` (`tool_id`);--> statement-breakpoint
CREATE INDEX `photo_ticket_idx` ON `photo` (`ticket_id`);--> statement-breakpoint
CREATE INDEX `photo_expense_idx` ON `photo` (`expense_id`);--> statement-breakpoint
ALTER TABLE `purchase_line` ADD `kind` text DEFAULT 'stock' NOT NULL;--> statement-breakpoint
ALTER TABLE `purchase_line` ADD `ticket_id` integer REFERENCES repair_ticket(id) ON DELETE set null;