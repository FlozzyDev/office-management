CREATE TABLE `amenities` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `audit_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`timestamp` integer NOT NULL,
	`actor_type` text NOT NULL,
	`actor_user_id` text,
	`actor_email` text,
	`actor_name` text,
	`action` text NOT NULL,
	`category` text NOT NULL,
	`resource_type` text NOT NULL,
	`resource_id` text,
	`resource_name` text,
	`changes` text,
	`reason` text
);
--> statement-breakpoint
CREATE INDEX `audit_resource` ON `audit_logs` (`resource_type`,`resource_id`);--> statement-breakpoint
CREATE INDEX `audit_category_time` ON `audit_logs` (`category`,`timestamp`);--> statement-breakpoint
CREATE INDEX `audit_time` ON `audit_logs` (`timestamp`,`id`);--> statement-breakpoint
CREATE TABLE `floor_icons` (
	`id` text PRIMARY KEY NOT NULL,
	`floor_id` text NOT NULL,
	`template_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`show_label` integer,
	`color` text,
	`size_tier` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`floor_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `floor_icons_floor` ON `floor_icons` (`floor_id`);--> statement-breakpoint
CREATE INDEX `floor_icons_template` ON `floor_icons` (`template_id`);--> statement-breakpoint
CREATE TABLE `floor_labels` (
	`id` text PRIMARY KEY NOT NULL,
	`floor_id` text NOT NULL,
	`text` text NOT NULL,
	`font_size` real,
	`color` text,
	`has_background` integer,
	`background_color` text,
	`max_width` real,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`floor_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `floor_labels_floor` ON `floor_labels` (`floor_id`);--> statement-breakpoint
CREATE TABLE `floor_objects` (
	`id` text PRIMARY KEY NOT NULL,
	`floor_id` text NOT NULL,
	`template_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`theme` text,
	`linked_space_id` text,
	`draw_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`floor_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `floor_objects_floor` ON `floor_objects` (`floor_id`,`draw_order`);--> statement-breakpoint
CREATE INDEX `floor_objects_template` ON `floor_objects` (`template_id`);--> statement-breakpoint
CREATE TABLE `icon_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`category` text NOT NULL,
	`svg_data` text,
	`order` integer,
	`width` real NOT NULL,
	`height` real NOT NULL,
	`deprecated` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `icon_templates_key_unique` ON `icon_templates` (`key`);--> statement-breakpoint
CREATE TABLE `job_runs` (
	`name` text PRIMARY KEY NOT NULL,
	`last_run_at` integer NOT NULL,
	`last_error` text
);
--> statement-breakpoint
CREATE TABLE `layouts` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`floor_id` text NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`positions` text DEFAULT '{}' NOT NULL,
	`visibility` text DEFAULT '{}' NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`floor_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `layouts_floor` ON `layouts` (`floor_id`);--> statement-breakpoint
CREATE UNIQUE INDEX `layouts_one_default` ON `layouts` (`floor_id`) WHERE is_default = 1;--> statement-breakpoint
CREATE TABLE `notifications` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`user_email` text NOT NULL,
	`user_name` text,
	`event_type` text NOT NULL,
	`channel` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`subject` text,
	`text_preview` text,
	`reference_id` text,
	`reference_type` text,
	`context` text,
	`error` text,
	`read_at` integer,
	`dismissed_at` integer,
	`sent_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `notifications_user_feed` ON `notifications` (`user_id`,`channel`,`dismissed_at`,`created_at`);--> statement-breakpoint
CREATE INDEX `notifications_status` ON `notifications` (`status`,`created_at`);--> statement-breakpoint
CREATE INDEX `notifications_reference` ON `notifications` (`reference_id`);--> statement-breakpoint
CREATE TABLE `object_templates` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`type` text NOT NULL,
	`variant` text,
	`order` integer,
	`category` text NOT NULL,
	`svg_data` text NOT NULL,
	`width` real NOT NULL,
	`height` real NOT NULL,
	`reservable_option` integer,
	`themeable` integer,
	`seat_anchor_x` real,
	`seat_anchor_y` real,
	`deprecated` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `object_templates_key_unique` ON `object_templates` (`key`);--> statement-breakpoint
CREATE INDEX `object_templates_type` ON `object_templates` (`type`);--> statement-breakpoint
CREATE TABLE `places` (
	`id` text PRIMARY KEY NOT NULL,
	`type` text NOT NULL,
	`name` text NOT NULL,
	`parent_id` text,
	`order_key` text NOT NULL,
	`display_picture` text,
	`is_hidden` integer DEFAULT false NOT NULL,
	`is_available` integer DEFAULT true NOT NULL,
	`is_24_hour` integer DEFAULT false NOT NULL,
	`space_type_policies` text,
	`working_hours_config` text,
	`deleted_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `places_parent_order` ON `places` (`parent_id`,`order_key`);--> statement-breakpoint
CREATE INDEX `places_parent_type` ON `places` (`parent_id`,`type`);--> statement-breakpoint
CREATE TABLE `reservation_attendees` (
	`reservation_id` text NOT NULL,
	`position` integer NOT NULL,
	`user_id` text,
	`email` text NOT NULL,
	`display_name` text,
	`response_status` text NOT NULL,
	`optional` integer,
	PRIMARY KEY(`reservation_id`, `position`),
	FOREIGN KEY (`reservation_id`) REFERENCES `reservations`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `res_att_user` ON `reservation_attendees` (`user_id`);--> statement-breakpoint
CREATE TABLE `reservations` (
	`id` text PRIMARY KEY NOT NULL,
	`ical_uid` text NOT NULL,
	`space_id` text NOT NULL,
	`space_type_id` text NOT NULL,
	`place_id` text NOT NULL,
	`created_by` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`is_all_day` integer NOT NULL,
	`date` text NOT NULL,
	`start_datetime` integer,
	`end_datetime` integer,
	`status` text NOT NULL,
	`show_as` text DEFAULT 'busy' NOT NULL,
	`visibility` text DEFAULT 'default' NOT NULL,
	`organizer_user_id` text NOT NULL,
	`organizer_email` text NOT NULL,
	`organizer_display_name` text,
	`check_in_required` integer NOT NULL,
	`check_in_status` text NOT NULL,
	`checked_in_at` integer,
	`checked_out_at` integer,
	`auto_release_at` integer,
	`reminder_sent_at` integer,
	`cancelled_at` integer,
	`cancelled_by` text,
	`cancellation_reason` text,
	`conference_data` text,
	`source` text DEFAULT 'app' NOT NULL,
	`sequence` integer DEFAULT 0 NOT NULL,
	`google_event_id` text,
	`google_calendar_id` text,
	`google_etag` text,
	`google_last_synced_at` integer,
	`sync_status` text,
	`sync_error` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`space_id`) REFERENCES `spaces`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `res_space_status_date` ON `reservations` (`space_id`,`status`,`date`);--> statement-breakpoint
CREATE INDEX `res_space_status_time` ON `reservations` (`space_id`,`status`,`start_datetime`,`end_datetime`);--> statement-breakpoint
CREATE INDEX `res_place_date` ON `reservations` (`place_id`,`date`,`status`);--> statement-breakpoint
CREATE INDEX `res_organizer_date` ON `reservations` (`organizer_user_id`,`date`,`status`);--> statement-breakpoint
CREATE INDEX `res_quota` ON `reservations` (`created_by`,`space_type_id`,`date`,`status`);--> statement-breakpoint
CREATE INDEX `res_checkin` ON `reservations` (`check_in_status`,`auto_release_at`);--> statement-breakpoint
CREATE INDEX `res_checkin_date` ON `reservations` (`check_in_status`,`date`);--> statement-breakpoint
CREATE INDEX `res_date_start` ON `reservations` (`date`,`start_datetime`);--> statement-breakpoint
CREATE UNIQUE INDEX `res_google_event` ON `reservations` (`google_event_id`) WHERE google_event_id is not null;--> statement-breakpoint
CREATE TABLE `roles` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`permissions` text NOT NULL,
	`is_system` integer DEFAULT false NOT NULL,
	`is_default` integer DEFAULT false NOT NULL,
	`is_owner` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `roles_name` ON `roles` (lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX `roles_one_default` ON `roles` (`is_default`) WHERE is_default = 1;--> statement-breakpoint
CREATE UNIQUE INDEX `roles_one_owner` ON `roles` (`is_owner`) WHERE is_owner = 1;--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`name` text DEFAULT 'Office Management' NOT NULL,
	`logo_url` text,
	`logomark_url` text,
	`theme` text,
	`timezone` text DEFAULT 'UTC' NOT NULL,
	`audit_retention_days` integer DEFAULT 365 NOT NULL,
	`notification_config` text,
	`setup_completed_at` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `space_amenities` (
	`space_id` text NOT NULL,
	`amenity_id` text NOT NULL,
	PRIMARY KEY(`space_id`, `amenity_id`),
	FOREIGN KEY (`space_id`) REFERENCES `spaces`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`amenity_id`) REFERENCES `amenities`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `space_amenities_amenity` ON `space_amenities` (`amenity_id`);--> statement-breakpoint
CREATE TABLE `space_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`place_id` text NOT NULL,
	`name` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`color` text,
	`assignments` text DEFAULT '[]' NOT NULL,
	`restrict_to_assignments` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `space_groups_place_name` ON `space_groups` (`place_id`,`name`);--> statement-breakpoint
CREATE TABLE `space_types` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`prefix` text NOT NULL,
	`category` text NOT NULL,
	`description` text DEFAULT '' NOT NULL,
	`is_single_capacity` integer DEFAULT true NOT NULL,
	`is_reservable_default` integer DEFAULT true NOT NULL,
	`booking_policy` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `space_types_category_unique` ON `space_types` (`category`);--> statement-breakpoint
CREATE TABLE `space_visual_objects` (
	`id` text PRIMARY KEY NOT NULL,
	`key` text NOT NULL,
	`name` text NOT NULL,
	`family` text NOT NULL,
	`family_name` text NOT NULL,
	`variant` text NOT NULL,
	`category` text NOT NULL,
	`order` integer NOT NULL,
	`space_type_id` text NOT NULL,
	`svg_data` text NOT NULL,
	`width` real NOT NULL,
	`height` real NOT NULL,
	`seat_anchor_x` real NOT NULL,
	`seat_anchor_y` real NOT NULL,
	`reservable_option` integer NOT NULL,
	`deprecated` integer,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `space_visual_objects_key_unique` ON `space_visual_objects` (`key`);--> statement-breakpoint
CREATE TABLE `spaces` (
	`id` text PRIMARY KEY NOT NULL,
	`place_id` text NOT NULL,
	`space_type_id` text NOT NULL,
	`order_key` text NOT NULL,
	`name` text,
	`description` text,
	`label` text NOT NULL,
	`label_lines` text,
	`group_id` text,
	`restrict_to_assignments` integer DEFAULT false NOT NULL,
	`capacity` integer,
	`slots` integer DEFAULT 1 NOT NULL,
	`is_reservable` integer DEFAULT true NOT NULL,
	`is_active` integer DEFAULT true NOT NULL,
	`booking_policy` text,
	`owner_user_id` text,
	`space_owner` text,
	`assignments` text DEFAULT '[]' NOT NULL,
	`assignment_override` text,
	`template_id` text,
	`qr_version` integer DEFAULT 0 NOT NULL,
	`image_url` text,
	`gcal_enabled` integer,
	`gcal_resource_id` text,
	`gcal_calendar_id` text,
	`gcal_last_sync_at` integer,
	`gcal_last_sync_token` text,
	`gcal_last_sync_error` text,
	`deleted_at` integer,
	`deleted_by` text,
	`deletion_reason` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`space_type_id`) REFERENCES `space_types`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`group_id`) REFERENCES `space_groups`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `spaces_floor_type_order` ON `spaces` (`place_id`,`space_type_id`,`order_key`);--> statement-breakpoint
CREATE INDEX `spaces_floor_label` ON `spaces` (`place_id`,`label`);--> statement-breakpoint
CREATE INDEX `spaces_group` ON `spaces` (`group_id`);--> statement-breakpoint
CREATE INDEX `spaces_owner` ON `spaces` (`owner_user_id`);--> statement-breakpoint
CREATE INDEX `spaces_gcal_calendar` ON `spaces` (`gcal_calendar_id`);--> statement-breakpoint
CREATE TABLE `traces` (
	`id` text PRIMARY KEY NOT NULL,
	`place_id` text NOT NULL,
	`background_image_url` text,
	`background_image_transform` text,
	`background_image_natural_width` real,
	`background_image_natural_height` real,
	`background_image_visible` integer,
	`foundation` text,
	`wall_thickness` text,
	`floor_polygon` text,
	`default_label_font_size` real DEFAULT 16 NOT NULL,
	`sections` text DEFAULT '[]' NOT NULL,
	`doors` text DEFAULT '[]' NOT NULL,
	`door_color` text,
	`windows` text DEFAULT '[]' NOT NULL,
	`stairs` text DEFAULT '[]' NOT NULL,
	`rects` text DEFAULT '[]' NOT NULL,
	`bounds` text,
	`floor_texture_key` text,
	`floor_visible` integer,
	`orientation` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`place_id`) REFERENCES `places`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `traces_place_id_unique` ON `traces` (`place_id`);--> statement-breakpoint
CREATE TABLE `user_daily_status` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`date` text NOT NULL,
	`status` text NOT NULL,
	`source` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_daily_status_user_date` ON `user_daily_status` (`user_id`,`date`);--> statement-breakpoint
CREATE INDEX `user_daily_status_date` ON `user_daily_status` (`date`);--> statement-breakpoint
CREATE TABLE `user_departments` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`parent_id` text,
	`depth` integer DEFAULT 0 NOT NULL,
	`path` text DEFAULT '' NOT NULL,
	`sync_source` text DEFAULT 'manual' NOT NULL,
	`external_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `user_departments_parent` ON `user_departments` (`parent_id`);--> statement-breakpoint
CREATE INDEX `user_departments_name` ON `user_departments` (`name`);--> statement-breakpoint
CREATE TABLE `user_follows` (
	`user_id` text NOT NULL,
	`followed_user_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `followed_user_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`followed_user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `user_group_members` (
	`user_id` text NOT NULL,
	`group_id` text NOT NULL,
	PRIMARY KEY(`user_id`, `group_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`group_id`) REFERENCES `user_groups`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `user_group_members_group` ON `user_group_members` (`group_id`);--> statement-breakpoint
CREATE TABLE `user_groups` (
	`id` text PRIMARY KEY NOT NULL,
	`name` text NOT NULL,
	`description` text,
	`color` text,
	`source` text DEFAULT 'manual' NOT NULL,
	`email` text,
	`external_id` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `user_groups_name` ON `user_groups` (lower("name"));--> statement-breakpoint
CREATE TABLE `user_imports` (
	`id` text PRIMARY KEY NOT NULL,
	`created_by` text NOT NULL,
	`file_hash` text NOT NULL,
	`options` text NOT NULL,
	`rows` text NOT NULL,
	`summary` text NOT NULL,
	`status` text DEFAULT 'previewed' NOT NULL,
	`expires_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`access_subject` text,
	`external_id` text,
	`directory_source` text DEFAULT 'manual' NOT NULL,
	`name` text,
	`first_name` text,
	`last_name` text,
	`title` text,
	`profile_picture` text,
	`avatar` text,
	`status` text DEFAULT 'active' NOT NULL,
	`onboarding_completed` integer DEFAULT false NOT NULL,
	`joined_at` integer,
	`last_login_at` integer,
	`deleted_at` integer,
	`deleted_by` text,
	`role_id` text,
	`department_id` text,
	`manager_id` text,
	`cost_center` text,
	`employee_id` text,
	`phones` text DEFAULT '[]' NOT NULL,
	`primary_group_id` text,
	`theme_mode` text,
	`week_start_day` text,
	`favorite_place_id` text,
	`favorite_space_id` text,
	`status_defaults` text,
	`booking_allowances` text,
	`assigned_site_id` text,
	`assigned_building_id` text,
	`slack_user_id` text,
	`notification_preferences` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`role_id`) REFERENCES `roles`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`department_id`) REFERENCES `user_departments`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_live` ON `users` (`email`) WHERE status <> 'deleted';--> statement-breakpoint
CREATE INDEX `users_name_id` ON `users` (`name`,`id`);--> statement-breakpoint
CREATE INDEX `users_status` ON `users` (`status`);--> statement-breakpoint
CREATE INDEX `users_role` ON `users` (`role_id`);--> statement-breakpoint
CREATE INDEX `users_department` ON `users` (`department_id`);