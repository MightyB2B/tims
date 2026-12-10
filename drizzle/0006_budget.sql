CREATE TABLE `budget_target` (
	`bucket` text PRIMARY KEY NOT NULL,
	`monthly_cents` integer NOT NULL,
	`updated_at` integer DEFAULT (cast(unixepoch('subsecond') * 1000 as integer)) NOT NULL
);
--> statement-breakpoint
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
ALTER TABLE `photo` ADD `expense_id` integer REFERENCES expense(id);--> statement-breakpoint
CREATE INDEX `photo_expense_idx` ON `photo` (`expense_id`);