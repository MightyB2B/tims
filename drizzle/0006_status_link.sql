ALTER TABLE `repair_ticket` ADD `status_nonce` text;--> statement-breakpoint
ALTER TABLE `repair_ticket` ADD `status_token_hash` text;--> statement-breakpoint
CREATE UNIQUE INDEX `ticket_status_token_uq` ON `repair_ticket` (`status_token_hash`);