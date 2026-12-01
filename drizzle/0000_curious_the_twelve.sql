CREATE TABLE `status_blocks` (
	`viewer_id` text NOT NULL,
	`blocked_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	PRIMARY KEY(`viewer_id`, `blocked_id`)
);
--> statement-breakpoint
CREATE INDEX `status_blocks_expiry_idx` ON `status_blocks` (`expires_at`);--> statement-breakpoint
CREATE TABLE `status_notes` (
	`id` text PRIMARY KEY NOT NULL,
	`author_id` text NOT NULL,
	`area_id` text NOT NULL,
	`status` text NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT "status_notes_area_check" CHECK("status_notes"."area_id" IN ('station','avenue','hwarang','museum','west_park','naksaeng')),
	CONSTRAINT "status_notes_status_check" CHECK("status_notes"."status" IN ('walk','rest','coffee','explore'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `status_notes_author_id_unique` ON `status_notes` (`author_id`);--> statement-breakpoint
CREATE INDEX `status_notes_expiry_idx` ON `status_notes` (`expires_at`);--> statement-breakpoint
CREATE TABLE `status_rate_events` (
	`id` text PRIMARY KEY NOT NULL,
	`viewer_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "status_rate_kind_check" CHECK("status_rate_events"."kind" IN ('post','mutation'))
);
--> statement-breakpoint
CREATE INDEX `status_rate_viewer_time_idx` ON `status_rate_events` (`viewer_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `status_rate_time_idx` ON `status_rate_events` (`created_at`);--> statement-breakpoint
CREATE TABLE `status_reactions` (
	`note_id` text NOT NULL,
	`viewer_id` text NOT NULL,
	`reaction` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`note_id`, `viewer_id`),
	FOREIGN KEY (`note_id`) REFERENCES `status_notes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "status_reactions_kind_check" CHECK("status_reactions"."reaction" IN ('wave','leaf','coffee'))
);
--> statement-breakpoint
CREATE TABLE `status_reports` (
	`note_id` text NOT NULL,
	`viewer_id` text NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`note_id`, `viewer_id`),
	FOREIGN KEY (`note_id`) REFERENCES `status_notes`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "status_reports_reason_check" CHECK("status_reports"."reason" IN ('privacy','harassment','spam','unsafe'))
);
