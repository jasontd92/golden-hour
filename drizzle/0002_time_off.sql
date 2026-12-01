CREATE TABLE `activities` (
	`id` text PRIMARY KEY NOT NULL,
	`date` text NOT NULL,
	`name` text NOT NULL,
	`minutes` integer NOT NULL,
	`rpe` integer NOT NULL,
	`note` text,
	`logged_at` text NOT NULL,
	`device_id` text NOT NULL,
	`revision` integer NOT NULL,
	`deleted_at` text,
	`received_at` text NOT NULL
);
--> statement-breakpoint
CREATE TABLE `time_off` (
	`id` text PRIMARY KEY NOT NULL,
	`from_date` text NOT NULL,
	`to_date` text,
	`reason` text NOT NULL,
	`gear` text,
	`note` text,
	`logged_at` text NOT NULL,
	`device_id` text NOT NULL,
	`revision` integer NOT NULL,
	`deleted_at` text,
	`received_at` text NOT NULL
);
