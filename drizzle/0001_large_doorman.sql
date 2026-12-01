DROP INDEX `status_notes_author_id_unique`;--> statement-breakpoint
CREATE INDEX `status_notes_author_expiry_idx` ON `status_notes` (`author_id`,`expires_at`);