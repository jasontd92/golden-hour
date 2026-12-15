CREATE TABLE `away` (
	`id` text PRIMARY KEY NOT NULL,
	`from_date` text NOT NULL,
	`to_date` text NOT NULL,
	`place` text NOT NULL,
	`logged_at` text NOT NULL,
	`device_id` text NOT NULL,
	`revision` integer NOT NULL,
	`deleted_at` text,
	`received_at` text NOT NULL
);
