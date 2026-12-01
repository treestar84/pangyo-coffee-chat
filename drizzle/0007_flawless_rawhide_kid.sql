CREATE TABLE `cafe_checkin_blocks` (
	`viewer_id` text NOT NULL,
	`blocked_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	PRIMARY KEY(`viewer_id`, `blocked_id`),
	CONSTRAINT "cafe_checkin_blocks_self_check" CHECK("cafe_checkin_blocks"."viewer_id"<>"cafe_checkin_blocks"."blocked_id")
);
--> statement-breakpoint
CREATE INDEX `cafe_checkin_blocks_reverse_idx` ON `cafe_checkin_blocks` (`blocked_id`,`viewer_id`,`expires_at`);--> statement-breakpoint
CREATE INDEX `cafe_checkin_blocks_expiry_idx` ON `cafe_checkin_blocks` (`expires_at`);--> statement-breakpoint
CREATE TABLE `cafe_checkin_maintenance` (
	`id` integer PRIMARY KEY NOT NULL,
	`next_at` integer NOT NULL,
	`token` text NOT NULL,
	CONSTRAINT "cafe_checkin_maintenance_singleton_check" CHECK("cafe_checkin_maintenance"."id"=1)
);
--> statement-breakpoint
CREATE TABLE `cafe_checkin_profiles` (
	`viewer_id` text PRIMARY KEY NOT NULL,
	`keywords` text NOT NULL,
	`updated_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT "cafe_checkin_profiles_keywords_check" CHECK(json_valid("cafe_checkin_profiles"."keywords") AND json_type("cafe_checkin_profiles"."keywords")='array' AND json_array_length("cafe_checkin_profiles"."keywords")<=5)
);
--> statement-breakpoint
CREATE INDEX `cafe_checkin_profiles_expiry_idx` ON `cafe_checkin_profiles` (`expires_at`);--> statement-breakpoint
CREATE TABLE `cafe_checkin_proposals` (
	`id` text PRIMARY KEY NOT NULL,
	`checkin_id` text NOT NULL,
	`sender_id` text NOT NULL,
	`recipient_id` text NOT NULL,
	`request_id` text NOT NULL,
	`cafe_id` text NOT NULL,
	`sender_nickname` text NOT NULL,
	`recipient_nickname` text NOT NULL,
	`text` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	FOREIGN KEY (`checkin_id`) REFERENCES `cafe_checkins`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "cafe_checkin_proposals_status_check" CHECK("cafe_checkin_proposals"."status" IN ('pending','declined','deleted','reported','blocked','withdrawn')),
	CONSTRAINT "cafe_checkin_proposals_not_self_check" CHECK("cafe_checkin_proposals"."sender_id"<>"cafe_checkin_proposals"."recipient_id"),
	CONSTRAINT "cafe_checkin_proposals_text_check" CHECK(length("cafe_checkin_proposals"."text")<=140),
	CONSTRAINT "cafe_checkin_proposals_ttl_check" CHECK("cafe_checkin_proposals"."expires_at"<="cafe_checkin_proposals"."created_at"+86400000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cafe_checkin_proposal_once_idx` ON `cafe_checkin_proposals` (`sender_id`,`checkin_id`);--> statement-breakpoint
CREATE INDEX `cafe_checkin_proposals_sender_idx` ON `cafe_checkin_proposals` (`sender_id`,`expires_at`);--> statement-breakpoint
CREATE INDEX `cafe_checkin_proposals_recipient_idx` ON `cafe_checkin_proposals` (`recipient_id`,`expires_at`);--> statement-breakpoint
CREATE INDEX `cafe_checkin_proposals_expiry_idx` ON `cafe_checkin_proposals` (`expires_at`);--> statement-breakpoint
CREATE TABLE `cafe_checkin_receipts` (
	`viewer_id` text NOT NULL,
	`request_id` text NOT NULL,
	`kind` text NOT NULL,
	`result_id` text NOT NULL,
	`fingerprint` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`viewer_id`, `request_id`),
	CONSTRAINT "cafe_checkin_receipts_kind_check" CHECK("cafe_checkin_receipts"."kind" IN ('checkin','proposal','profile','mutation'))
);
--> statement-breakpoint
CREATE INDEX `cafe_checkin_receipts_rate_idx` ON `cafe_checkin_receipts` (`viewer_id`,`kind`,`created_at`);--> statement-breakpoint
CREATE INDEX `cafe_checkin_receipts_expiry_idx` ON `cafe_checkin_receipts` (`created_at`);--> statement-breakpoint
CREATE TABLE `cafe_checkin_reports` (
	`proposal_id` text NOT NULL,
	`viewer_id` text NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`proposal_id`, `viewer_id`),
	FOREIGN KEY (`proposal_id`) REFERENCES `cafe_checkin_proposals`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "cafe_checkin_reports_reason_check" CHECK("cafe_checkin_reports"."reason" IN ('privacy','harassment','spam','unsafe'))
);
--> statement-breakpoint
CREATE TABLE `cafe_checkin_state` (
	`viewer_id` text PRIMARY KEY NOT NULL,
	`checkin_request_at` integer DEFAULT 0 NOT NULL,
	`profile_request_at` integer DEFAULT 0 NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `cafe_checkin_state_expiry_idx` ON `cafe_checkin_state` (`expires_at`);--> statement-breakpoint
CREATE TABLE `cafe_checkins` (
	`viewer_id` text PRIMARY KEY NOT NULL,
	`id` text NOT NULL,
	`cafe_id` text NOT NULL,
	`nickname` text NOT NULL,
	`keywords` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT "cafe_checkins_ttl_check" CHECK("cafe_checkins"."expires_at"="cafe_checkins"."created_at"+7200000),
	CONSTRAINT "cafe_checkins_keywords_check" CHECK(json_valid("cafe_checkins"."keywords") AND json_type("cafe_checkins"."keywords")='array' AND json_array_length("cafe_checkins"."keywords")<=5)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cafe_checkins_id_idx` ON `cafe_checkins` (`id`);--> statement-breakpoint
CREATE INDEX `cafe_checkins_cafe_expiry_idx` ON `cafe_checkins` (`cafe_id`,`expires_at`);--> statement-breakpoint
CREATE INDEX `cafe_checkins_expiry_idx` ON `cafe_checkins` (`expires_at`);