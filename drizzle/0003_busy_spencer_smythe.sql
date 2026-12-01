CREATE TABLE `shared_plan_rates` (
	`id` text PRIMARY KEY NOT NULL,
	`viewer_id` text NOT NULL,
	`kind` text NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "shared_plan_rates_kind_check" CHECK("shared_plan_rates"."kind" IN ('post','mutation'))
);
--> statement-breakpoint
CREATE INDEX `shared_plan_rates_viewer_time_idx` ON `shared_plan_rates` (`viewer_id`,`created_at`);--> statement-breakpoint
CREATE INDEX `shared_plan_rates_time_idx` ON `shared_plan_rates` (`created_at`);--> statement-breakpoint
CREATE TABLE `shared_plan_reports` (
	`plan_id` text NOT NULL,
	`viewer_id` text NOT NULL,
	`reason` text NOT NULL,
	`created_at` integer NOT NULL,
	PRIMARY KEY(`plan_id`, `viewer_id`),
	FOREIGN KEY (`plan_id`) REFERENCES `shared_plans`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "shared_plan_report_reason_check" CHECK("shared_plan_reports"."reason" IN ('privacy','harassment','spam','unsafe'))
);
--> statement-breakpoint
CREATE TABLE `shared_plans` (
	`id` text PRIMARY KEY NOT NULL,
	`author_id` text NOT NULL,
	`cafe_id` text NOT NULL,
	`starts_at` integer NOT NULL,
	`minutes` integer NOT NULL,
	`ends_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	CONSTRAINT "shared_plans_minutes_check" CHECK("shared_plans"."minutes" IN (30,60,90)),
	CONSTRAINT "shared_plans_end_check" CHECK("shared_plans"."ends_at" = "shared_plans"."starts_at" + "shared_plans"."minutes" * 60000)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `shared_plans_duplicate_idx` ON `shared_plans` (`author_id`,`cafe_id`,`starts_at`,`minutes`);--> statement-breakpoint
CREATE INDEX `shared_plans_expiry_idx` ON `shared_plans` (`ends_at`);--> statement-breakpoint
CREATE INDEX `shared_plans_author_expiry_idx` ON `shared_plans` (`author_id`,`ends_at`);