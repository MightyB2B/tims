ALTER TABLE `location` ADD `layout` text DEFAULT 'loose' NOT NULL;--> statement-breakpoint
UPDATE `location` SET `layout` = 'rows';--> statement-breakpoint
ALTER TABLE `location` ADD `notes` text;--> statement-breakpoint
ALTER TABLE `location` ADD `photo_id` text;--> statement-breakpoint
ALTER TABLE `photo` ADD `location_id` integer REFERENCES location(id) ON DELETE cascade;--> statement-breakpoint
CREATE INDEX `photo_location_idx` ON `photo` (`location_id`);