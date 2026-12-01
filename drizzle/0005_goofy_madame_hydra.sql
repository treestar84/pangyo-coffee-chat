CREATE TABLE `room_blocks` (
	`viewer_id` text NOT NULL,
	`cafe_id` text NOT NULL,
	`blocked_id` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	PRIMARY KEY(`viewer_id`, `cafe_id`, `blocked_id`)
);
--> statement-breakpoint
CREATE INDEX `room_blocks_expiry_idx` ON `room_blocks` (`expires_at`);--> statement-breakpoint
CREATE TABLE `room_maintenance` (
	`id` integer PRIMARY KEY NOT NULL,
	`next_at` integer NOT NULL,
	`token` text NOT NULL,
	CONSTRAINT "room_maintenance_singleton_check" CHECK("room_maintenance"."id"=1)
);
--> statement-breakpoint
CREATE TABLE `room_messages` (
	`id` text PRIMARY KEY NOT NULL,
	`cafe_id` text NOT NULL,
	`author_id` text NOT NULL,
	`presence_id` text NOT NULL,
	`label` text NOT NULL,
	`text` text NOT NULL,
	`created_at` integer NOT NULL,
	`expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `room_messages_cafe_time_idx` ON `room_messages` (`cafe_id`,`created_at`,`id`);--> statement-breakpoint
CREATE INDEX `room_messages_expiry_idx` ON `room_messages` (`expires_at`);--> statement-breakpoint
CREATE TABLE `room_presence` (
	`viewer_id` text PRIMARY KEY NOT NULL,
	`cafe_id` text NOT NULL,
	`id` text NOT NULL,
	`label` text NOT NULL,
	`avatar` text NOT NULL,
	`pose` text NOT NULL,
	`seq` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`expires_at` integer NOT NULL,
	CONSTRAINT "room_presence_seq_check" CHECK("room_presence"."seq" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `room_presence_id_idx` ON `room_presence` (`id`);--> statement-breakpoint
CREATE INDEX `room_presence_cafe_expiry_idx` ON `room_presence` (`cafe_id`,`expires_at`);--> statement-breakpoint
CREATE INDEX `room_presence_expiry_idx` ON `room_presence` (`expires_at`);--> statement-breakpoint
CREATE TABLE `room_receipts` (
	`viewer_id` text NOT NULL,
	`request_id` text NOT NULL,
	`cafe_id` text NOT NULL,
	`kind` text NOT NULL,
	`result_id` text NOT NULL,
	`fingerprint` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`viewer_id`, `request_id`),
	CONSTRAINT "room_receipts_kind_check" CHECK("room_receipts"."kind" IN ('join','message','mutation'))
);
--> statement-breakpoint
CREATE INDEX `room_receipts_rate_idx` ON `room_receipts` (`viewer_id`,`kind`,`created_at`);--> statement-breakpoint
CREATE INDEX `room_receipts_expiry_idx` ON `room_receipts` (`created_at`);--> statement-breakpoint
CREATE TABLE `room_reports` (
	`message_id` text NOT NULL,
	`viewer_id` text NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`message_id`, `viewer_id`),
	FOREIGN KEY (`message_id`) REFERENCES `room_messages`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "room_reports_reason_check" CHECK("room_reports"."reason" IN ('privacy','harassment','spam','unsafe'))
);
