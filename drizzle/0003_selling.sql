ALTER TABLE `item` ADD `listing_url` text;--> statement-breakpoint
ALTER TABLE `item` ADD `asking_cents` integer;--> statement-breakpoint
ALTER TABLE `item` ADD `sold_cents` integer;--> statement-breakpoint
ALTER TABLE `item` ADD `sale_fees_cents` integer;--> statement-breakpoint
ALTER TABLE `item` ADD `postage_cents` integer;--> statement-breakpoint
ALTER TABLE `item` ADD `sold_on` text;--> statement-breakpoint
ALTER TABLE `item` ADD `sold_at` integer;--> statement-breakpoint
CREATE INDEX `item_sold_at_idx` ON `item` (`sold_at`);