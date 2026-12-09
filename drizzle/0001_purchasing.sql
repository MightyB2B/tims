CREATE TABLE `purchase_line` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`po_id` integer NOT NULL,
	`description` text NOT NULL,
	`category_id` integer,
	`qty` integer DEFAULT 1 NOT NULL,
	`unit_price_cents` integer DEFAULT 0 NOT NULL,
	`received_qty` integer DEFAULT 0 NOT NULL,
	`allocated_cents` integer DEFAULT 0 NOT NULL,
	`sort` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`po_id`) REFERENCES `purchase_order`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `line_po_idx` ON `purchase_line` (`po_id`);--> statement-breakpoint
CREATE TABLE `purchase_order` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`number` text NOT NULL,
	`marketplace` text DEFAULT 'ebay' NOT NULL,
	`seller` text,
	`order_ref` text,
	`url` text,
	`ordered_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`shipping_cents` integer DEFAULT 0 NOT NULL,
	`fees_cents` integer DEFAULT 0 NOT NULL,
	`tax_cents` integer DEFAULT 0 NOT NULL,
	`status` text DEFAULT 'ordered' NOT NULL,
	`notes` text,
	`created_by` text,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`created_by`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `po_number_uq` ON `purchase_order` (`number`);--> statement-breakpoint
CREATE INDEX `po_status_idx` ON `purchase_order` (`status`);--> statement-breakpoint
CREATE TABLE `shipment` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`po_id` integer NOT NULL,
	`carrier` text DEFAULT 'other' NOT NULL,
	`tracking_number` text NOT NULL,
	`status` text DEFAULT 'unknown' NOT NULL,
	`status_text` text,
	`eta` integer,
	`delivered_at` integer,
	`events` text,
	`last_checked_at` integer,
	`last_error` text,
	`manual` integer DEFAULT false NOT NULL,
	`created_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL,
	FOREIGN KEY (`po_id`) REFERENCES `purchase_order`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `shipment_po_idx` ON `shipment` (`po_id`);--> statement-breakpoint
CREATE INDEX `shipment_status_idx` ON `shipment` (`status`);--> statement-breakpoint
ALTER TABLE `item` ADD `purchase_line_id` integer REFERENCES purchase_line(id) ON DELETE set null;--> statement-breakpoint
CREATE INDEX `item_purchase_line_idx` ON `item` (`purchase_line_id`);