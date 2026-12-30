CREATE TABLE `app_settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`timezone` text NOT NULL,
	CONSTRAINT "app_settings_singleton_id" CHECK("app_settings"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE `cycle_stage` (
	`id` text PRIMARY KEY NOT NULL,
	`cycle_id` text NOT NULL,
	`stage_key` text NOT NULL,
	`position` integer NOT NULL,
	`is_required` integer NOT NULL,
	`notes` text DEFAULT '' NOT NULL,
	`status` text NOT NULL,
	`skip_reason` text,
	`confirmed_at` text,
	`updated_at` text NOT NULL,
	FOREIGN KEY (`cycle_id`) REFERENCES `learning_cycle`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "cycle_stage_position_positive" CHECK("cycle_stage"."position" > 0),
	CONSTRAINT "cycle_stage_is_required_valid" CHECK("cycle_stage"."is_required" IN (0, 1)),
	CONSTRAINT "cycle_stage_status_valid" CHECK("cycle_stage"."status" IN ('pending', 'in_progress', 'completed', 'skipped')),
	CONSTRAINT "cycle_stage_skip_reason_required_when_skipped" CHECK("cycle_stage"."status" <> 'skipped' OR ("cycle_stage"."skip_reason" IS NOT NULL AND trim("cycle_stage"."skip_reason") <> '')),
	CONSTRAINT "cycle_stage_required_cannot_be_skipped" CHECK("cycle_stage"."status" <> 'skipped' OR "cycle_stage"."is_required" = 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cycle_stage_cycle_id_stage_key_unique` ON `cycle_stage` (`cycle_id`,`stage_key`);--> statement-breakpoint
CREATE UNIQUE INDEX `cycle_stage_cycle_id_position_unique` ON `cycle_stage` (`cycle_id`,`position`);--> statement-breakpoint
CREATE TABLE `cycle_topic` (
	`cycle_id` text NOT NULL,
	`topic_id` text NOT NULL,
	`is_primary` integer NOT NULL,
	PRIMARY KEY(`cycle_id`, `topic_id`),
	FOREIGN KEY (`cycle_id`) REFERENCES `learning_cycle`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`topic_id`) REFERENCES `topic`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "cycle_topic_is_primary_valid" CHECK("cycle_topic"."is_primary" IN (0, 1))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `cycle_topic_one_primary_idx` ON `cycle_topic` (`cycle_id`) WHERE "cycle_topic"."is_primary" = 1;--> statement-breakpoint
CREATE INDEX `cycle_topic_topic_id_idx` ON `cycle_topic` (`topic_id`);--> statement-breakpoint
CREATE TABLE `learning_cycle` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`problem` text NOT NULL,
	`status` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	`completed_at` text,
	`revision` integer DEFAULT 1 NOT NULL,
	CONSTRAINT "learning_cycle_title_nonblank" CHECK(trim("learning_cycle"."title") <> ''),
	CONSTRAINT "learning_cycle_status_valid" CHECK("learning_cycle"."status" IN ('draft', 'in_progress', 'completed', 'archived')),
	CONSTRAINT "learning_cycle_revision_positive" CHECK("learning_cycle"."revision" >= 1)
);
--> statement-breakpoint
CREATE INDEX `learning_cycle_status_idx` ON `learning_cycle` (`status`);--> statement-breakpoint
CREATE INDEX `learning_cycle_updated_at_idx` ON `learning_cycle` (`updated_at`);--> statement-breakpoint
CREATE TABLE `phase` (
	`id` text PRIMARY KEY NOT NULL,
	`title` text NOT NULL,
	`position` integer NOT NULL,
	`description` text NOT NULL,
	CONSTRAINT "phase_position_positive" CHECK("phase"."position" > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `phase_position_unique` ON `phase` (`position`);--> statement-breakpoint
CREATE TABLE `topic` (
	`id` text PRIMARY KEY NOT NULL,
	`phase_id` text NOT NULL,
	`title` text NOT NULL,
	`position` integer NOT NULL,
	`concept` text NOT NULL,
	`mathematics` text NOT NULL,
	`applications` text NOT NULL,
	`python_notes` text NOT NULL,
	`visualization_notes` text NOT NULL,
	`limitations` text NOT NULL,
	`content_version` integer DEFAULT 1 NOT NULL,
	FOREIGN KEY (`phase_id`) REFERENCES `phase`(`id`) ON UPDATE no action ON DELETE restrict,
	CONSTRAINT "topic_position_positive" CHECK("topic"."position" > 0),
	CONSTRAINT "topic_content_version_positive" CHECK("topic"."content_version" >= 1)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `topic_phase_id_position_unique` ON `topic` (`phase_id`,`position`);