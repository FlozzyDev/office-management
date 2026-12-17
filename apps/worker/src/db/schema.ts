import { sql } from "drizzle-orm";
import {
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";
import { newId } from "./ids";

const id = () =>
	text("id")
		.primaryKey()
		.$defaultFn(() => newId());
const bool = (name: string) => integer(name, { mode: "boolean" });
const time = (name: string) => integer(name, { mode: "timestamp_ms" });
const json = <T>(name: string) => text(name, { mode: "json" }).$type<T>();
const stamps = {
	createdAt: time("created_at")
		.notNull()
		.$defaultFn(() => new Date()),
	updatedAt: time("updated_at")
		.notNull()
		.$defaultFn(() => new Date())
		.$onUpdateFn(() => new Date()),
};

// ---------------------------------------------------------------- settings

export const settings = sqliteTable("settings", {
	id: integer("id").primaryKey(), // always 1
	name: text("name").notNull().default("Office Management"),
	logoUrl: text("logo_url"),
	logomarkUrl: text("logomark_url"),
	theme: json<Record<string, string>>("theme"),
	timezone: text("timezone").notNull().default("UTC"),
	auditRetentionDays: integer("audit_retention_days").notNull().default(365),
	notificationConfig: json<unknown>("notification_config"),
	setupCompletedAt: time("setup_completed_at"),
	...stamps,
});

// ------------------------------------------------------------------ places

export const places = sqliteTable(
	"places",
	{
		id: id(),
		type: text("type", { enum: ["Site", "Building", "Floor"] }).notNull(),
		name: text("name").notNull(),
		parentId: text("parent_id"),
		orderKey: text("order_key").notNull(),
		displayPicture: text("display_picture"),
		isHidden: bool("is_hidden").notNull().default(false),
		isAvailable: bool("is_available").notNull().default(true),
		is24Hour: bool("is_24_hour").notNull().default(false),
		// { [spaceTypeId]: partial booking policy }, building layer of the cascade
		spaceTypePolicies: json<Record<string, unknown>>("space_type_policies"),
		// { timezone, inherits, schedule, exceptions[] }
		workingHoursConfig: json<unknown>("working_hours_config"),
		deletedAt: time("deleted_at"),
		...stamps,
	},
	(t) => [
		index("places_parent_order").on(t.parentId, t.orderKey),
		index("places_parent_type").on(t.parentId, t.type),
	],
);

export const spaceTypes = sqliteTable("space_types", {
	id: id(),
	name: text("name").notNull(),
	prefix: text("prefix").notNull(),
	category: text("category", {
		enum: ["workspace", "spot", "room", "office", "parking", "aoi"],
	})
		.notNull()
		.unique(),
	description: text("description").notNull().default(""),
	isSingleCapacity: bool("is_single_capacity").notNull().default(true),
	isReservableDefault: bool("is_reservable_default").notNull().default(true),
	bookingPolicy: json<unknown>("booking_policy"),
	...stamps,
});

export const amenities = sqliteTable("amenities", {
	id: id(),
	name: text("name").notNull(),
	description: text("description").notNull().default(""),
	...stamps,
});

export const spaceGroups = sqliteTable(
	"space_groups",
	{
		id: id(),
		placeId: text("place_id")
			.notNull()
			.references(() => places.id),
		name: text("name").notNull(),
		description: text("description").notNull().default(""),
		color: text("color"),
		assignments: json<unknown[]>("assignments").notNull().default(sql`'[]'`),
		restrictToAssignments: bool("restrict_to_assignments").notNull().default(false),
		...stamps,
	},
	(t) => [index("space_groups_place_name").on(t.placeId, t.name)],
);

export const spaces = sqliteTable(
	"spaces",
	{
		id: id(),
		placeId: text("place_id")
			.notNull()
			.references(() => places.id),
		spaceTypeId: text("space_type_id")
			.notNull()
			.references(() => spaceTypes.id),
		orderKey: text("order_key").notNull(),
		name: text("name"),
		description: text("description"),
		label: text("label").notNull(),
		labelLines: json<string[]>("label_lines"),
		groupId: text("group_id").references(() => spaceGroups.id, { onDelete: "set null" }),
		restrictToAssignments: bool("restrict_to_assignments").notNull().default(false),
		capacity: integer("capacity"),
		slots: integer("slots").notNull().default(1),
		isReservable: bool("is_reservable").notNull().default(true),
		isActive: bool("is_active").notNull().default(true),
		bookingPolicy: json<unknown>("booking_policy"),
		ownerUserId: text("owner_user_id"),
		spaceOwner: json<unknown>("space_owner"),
		assignments: json<unknown[]>("assignments").notNull().default(sql`'[]'`),
		assignmentOverride: json<unknown>("assignment_override"),
		templateId: text("template_id"),
		qrVersion: integer("qr_version").notNull().default(0),
		imageUrl: text("image_url"),
		gcalEnabled: bool("gcal_enabled"),
		gcalResourceId: text("gcal_resource_id"),
		gcalCalendarId: text("gcal_calendar_id"),
		gcalLastSyncAt: time("gcal_last_sync_at"),
		gcalLastSyncToken: text("gcal_last_sync_token"),
		gcalLastSyncError: text("gcal_last_sync_error"),
		deletedAt: time("deleted_at"),
		deletedBy: text("deleted_by"),
		deletionReason: text("deletion_reason", { enum: ["admin", "place_deleted"] }),
		...stamps,
	},
	(t) => [
		uniqueIndex("spaces_floor_type_order").on(t.placeId, t.spaceTypeId, t.orderKey),
		index("spaces_floor_label").on(t.placeId, t.label),
		index("spaces_group").on(t.groupId),
		index("spaces_owner").on(t.ownerUserId),
		index("spaces_gcal_calendar").on(t.gcalCalendarId),
	],
);

export const spaceAmenities = sqliteTable(
	"space_amenities",
	{
		spaceId: text("space_id")
			.notNull()
			.references(() => spaces.id, { onDelete: "cascade" }),
		amenityId: text("amenity_id")
			.notNull()
			.references(() => amenities.id, { onDelete: "cascade" }),
	},
	(t) => [
		primaryKey({ columns: [t.spaceId, t.amenityId] }),
		index("space_amenities_amenity").on(t.amenityId),
	],
);

// -------------------------------------------------------------------- maps

export const traces = sqliteTable("traces", {
	id: id(),
	placeId: text("place_id")
		.notNull()
		.unique()
		.references(() => places.id, { onDelete: "cascade" }),
	backgroundImageUrl: text("background_image_url"),
	backgroundImageTransform: json<{ x: number; y: number; scale: number }>(
		"background_image_transform",
	),
	backgroundImageNaturalWidth: real("background_image_natural_width"),
	backgroundImageNaturalHeight: real("background_image_natural_height"),
	backgroundImageVisible: bool("background_image_visible"),
	foundation: json<unknown>("foundation"),
	wallThickness: json<unknown>("wall_thickness"),
	floorPolygon: json<[number, number][]>("floor_polygon"),
	defaultLabelFontSize: real("default_label_font_size").notNull().default(16),
	sections: json<unknown[]>("sections").notNull().default(sql`'[]'`),
	doors: json<unknown[]>("doors").notNull().default(sql`'[]'`),
	doorColor: text("door_color"),
	windows: json<unknown[]>("windows").notNull().default(sql`'[]'`),
	stairs: json<unknown[]>("stairs").notNull().default(sql`'[]'`),
	rects: json<unknown[]>("rects").notNull().default(sql`'[]'`),
	bounds: json<unknown>("bounds"),
	floorTextureKey: text("floor_texture_key"),
	floorVisible: bool("floor_visible"),
	orientation: integer("orientation").notNull().default(0),
	...stamps,
});

export const layouts = sqliteTable(
	"layouts",
	{
		id: id(),
		name: text("name").notNull(),
		floorId: text("floor_id")
			.notNull()
			.references(() => places.id, { onDelete: "cascade" }),
		isDefault: bool("is_default").notNull().default(false),
		positions: json<Record<string, unknown>>("positions").notNull().default(sql`'{}'`),
		visibility: json<Record<string, boolean>>("visibility").notNull().default(sql`'{}'`),
		...stamps,
	},
	(t) => [
		index("layouts_floor").on(t.floorId),
		uniqueIndex("layouts_one_default").on(t.floorId).where(sql`is_default = 1`),
	],
);

export const floorObjects = sqliteTable(
	"floor_objects",
	{
		id: id(),
		floorId: text("floor_id")
			.notNull()
			.references(() => places.id, { onDelete: "cascade" }),
		templateId: text("template_id").notNull(),
		name: text("name").notNull(),
		description: text("description"),
		theme: text("theme"),
		linkedSpaceId: text("linked_space_id"),
		drawOrder: integer("draw_order").notNull().default(0),
		...stamps,
	},
	(t) => [
		index("floor_objects_floor").on(t.floorId, t.drawOrder),
		index("floor_objects_template").on(t.templateId),
	],
);

export const floorIcons = sqliteTable(
	"floor_icons",
	{
		id: id(),
		floorId: text("floor_id")
			.notNull()
			.references(() => places.id, { onDelete: "cascade" }),
		templateId: text("template_id").notNull(),
		name: text("name").notNull(),
		description: text("description"),
		showLabel: bool("show_label"),
		color: text("color"),
		sizeTier: text("size_tier", { enum: ["item", "room", "large"] }),
		...stamps,
	},
	(t) => [index("floor_icons_floor").on(t.floorId), index("floor_icons_template").on(t.templateId)],
);

export const floorLabels = sqliteTable(
	"floor_labels",
	{
		id: id(),
		floorId: text("floor_id")
			.notNull()
			.references(() => places.id, { onDelete: "cascade" }),
		text: text("text").notNull(),
		fontSize: real("font_size"),
		color: text("color"),
		hasBackground: bool("has_background"),
		backgroundColor: text("background_color"),
		maxWidth: real("max_width"),
		...stamps,
	},
	(t) => [index("floor_labels_floor").on(t.floorId)],
);

// Library art. Seeded from library/ at deploy; read-only at runtime.
export const spaceVisualObjects = sqliteTable("space_visual_objects", {
	id: id(),
	key: text("key").notNull().unique(),
	name: text("name").notNull(),
	family: text("family").notNull(),
	familyName: text("family_name").notNull(),
	variant: text("variant").notNull(),
	category: text("category").notNull(),
	order: integer("order").notNull(),
	spaceTypeId: text("space_type_id").notNull(),
	svgData: text("svg_data").notNull(),
	width: real("width").notNull(),
	height: real("height").notNull(),
	seatAnchorX: real("seat_anchor_x").notNull(),
	seatAnchorY: real("seat_anchor_y").notNull(),
	reservableOption: bool("reservable_option").notNull(),
	deprecated: bool("deprecated"),
	...stamps,
});

export const objectTemplates = sqliteTable(
	"object_templates",
	{
		id: id(),
		key: text("key").notNull().unique(),
		name: text("name").notNull(),
		type: text("type").notNull(),
		variant: text("variant"),
		order: integer("order"),
		category: text("category").notNull(),
		svgData: text("svg_data").notNull(),
		width: real("width").notNull(),
		height: real("height").notNull(),
		reservableOption: bool("reservable_option"),
		themeable: bool("themeable"),
		seatAnchorX: real("seat_anchor_x"),
		seatAnchorY: real("seat_anchor_y"),
		deprecated: bool("deprecated"),
		...stamps,
	},
	(t) => [index("object_templates_type").on(t.type)],
);

export const iconTemplates = sqliteTable("icon_templates", {
	id: id(),
	key: text("key").notNull().unique(),
	name: text("name").notNull(),
	category: text("category").notNull(),
	svgData: text("svg_data"),
	order: integer("order"),
	width: real("width").notNull(),
	height: real("height").notNull(),
	deprecated: bool("deprecated"),
	...stamps,
});

// ------------------------------------------------------------------ people

export const roles = sqliteTable(
	"roles",
	{
		id: id(),
		name: text("name").notNull(),
		description: text("description"),
		permissions: json<string[]>("permissions").notNull(),
		isSystem: bool("is_system").notNull().default(false),
		isDefault: bool("is_default").notNull().default(false),
		isOwner: bool("is_owner").notNull().default(false),
		...stamps,
	},
	(t) => [
		uniqueIndex("roles_name").on(sql`lower(${t.name})`),
		uniqueIndex("roles_one_default").on(t.isDefault).where(sql`is_default = 1`),
		uniqueIndex("roles_one_owner").on(t.isOwner).where(sql`is_owner = 1`),
	],
);

export const userGroups = sqliteTable(
	"user_groups",
	{
		id: id(),
		name: text("name").notNull(),
		description: text("description"),
		color: text("color"),
		source: text("source").notNull().default("manual"),
		email: text("email"),
		externalId: text("external_id"),
		...stamps,
	},
	(t) => [uniqueIndex("user_groups_name").on(sql`lower(${t.name})`)],
);

export const userDepartments = sqliteTable(
	"user_departments",
	{
		id: id(),
		name: text("name").notNull(),
		description: text("description"),
		parentId: text("parent_id"),
		depth: integer("depth").notNull().default(0),
		path: text("path").notNull().default(""),
		syncSource: text("sync_source").notNull().default("manual"),
		externalId: text("external_id"),
		...stamps,
	},
	(t) => [
		index("user_departments_parent").on(t.parentId),
		index("user_departments_name").on(t.name),
	],
);

export const users = sqliteTable(
	"users",
	{
		id: id(),
		email: text("email").notNull(), // always lowercased
		accessSubject: text("access_subject"),
		externalId: text("external_id"),
		directorySource: text("directory_source", { enum: ["access", "csv", "manual", "calendar"] })
			.notNull()
			.default("manual"),
		name: text("name"),
		firstName: text("first_name"),
		lastName: text("last_name"),
		title: text("title"),
		profilePicture: text("profile_picture"),
		avatar: json<{ type: string; url?: string; presetId?: string }>("avatar"),
		status: text("status", { enum: ["active", "suspended", "deleted"] })
			.notNull()
			.default("active"),
		onboardingCompleted: bool("onboarding_completed").notNull().default(false),
		joinedAt: time("joined_at"),
		lastLoginAt: time("last_login_at"),
		deletedAt: time("deleted_at"),
		deletedBy: text("deleted_by"),
		roleId: text("role_id").references(() => roles.id),
		departmentId: text("department_id").references(() => userDepartments.id, {
			onDelete: "set null",
		}),
		managerId: text("manager_id"),
		costCenter: text("cost_center"),
		employeeId: text("employee_id"),
		phones: json<unknown[]>("phones").notNull().default(sql`'[]'`),
		primaryGroupId: text("primary_group_id"),
		themeMode: text("theme_mode"),
		weekStartDay: text("week_start_day"),
		favoritePlaceId: text("favorite_place_id"),
		favoriteSpaceId: text("favorite_space_id"),
		statusDefaults: json<Record<string, string>>("status_defaults"),
		bookingAllowances: json<Record<string, number>>("booking_allowances"),
		assignedSiteId: text("assigned_site_id"),
		assignedBuildingId: text("assigned_building_id"),
		slackUserId: text("slack_user_id"),
		notificationPreferences: json<unknown>("notification_preferences"),
		...stamps,
	},
	(t) => [
		uniqueIndex("users_email_live").on(t.email).where(sql`status <> 'deleted'`),
		index("users_name_id").on(t.name, t.id),
		index("users_status").on(t.status),
		index("users_role").on(t.roleId),
		index("users_department").on(t.departmentId),
	],
);

export const userGroupMembers = sqliteTable(
	"user_group_members",
	{
		userId: text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		groupId: text("group_id")
			.notNull()
			.references(() => userGroups.id, { onDelete: "cascade" }),
	},
	(t) => [
		primaryKey({ columns: [t.userId, t.groupId] }),
		index("user_group_members_group").on(t.groupId),
	],
);

export const userFollows = sqliteTable(
	"user_follows",
	{
		userId: text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		followedUserId: text("followed_user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
	},
	(t) => [primaryKey({ columns: [t.userId, t.followedUserId] })],
);

export const userDailyStatus = sqliteTable(
	"user_daily_status",
	{
		id: id(),
		userId: text("user_id")
			.notNull()
			.references(() => users.id, { onDelete: "cascade" }),
		date: text("date").notNull(),
		status: text("status").notNull(),
		source: text("source").notNull(),
		...stamps,
	},
	(t) => [
		uniqueIndex("user_daily_status_user_date").on(t.userId, t.date),
		index("user_daily_status_date").on(t.date),
	],
);

export const userImports = sqliteTable("user_imports", {
	id: id(),
	createdBy: text("created_by").notNull(),
	fileHash: text("file_hash").notNull(),
	options: json<unknown>("options").notNull(),
	rows: json<unknown[]>("rows").notNull(),
	summary: json<unknown>("summary").notNull(),
	status: text("status", { enum: ["previewed", "applied"] })
		.notNull()
		.default("previewed"),
	expiresAt: time("expires_at").notNull(),
	...stamps,
});

// ------------------------------------------------------------ reservations

export const reservations = sqliteTable(
	"reservations",
	{
		id: id(),
		icalUid: text("ical_uid").notNull(),
		spaceId: text("space_id")
			.notNull()
			.references(() => spaces.id),
		spaceTypeId: text("space_type_id").notNull(),
		// The floor, copied from the space so floor queries need no join.
		placeId: text("place_id").notNull(),
		createdBy: text("created_by").notNull(),
		title: text("title").notNull(),
		description: text("description"),
		isAllDay: bool("is_all_day").notNull(),
		date: text("date").notNull(), // YYYY-MM-DD in the place's timezone
		startDatetime: time("start_datetime"),
		endDatetime: time("end_datetime"),
		status: text("status", { enum: ["confirmed", "tentative", "cancelled"] }).notNull(),
		showAs: text("show_as").notNull().default("busy"),
		visibility: text("visibility").notNull().default("default"),
		organizerUserId: text("organizer_user_id").notNull(),
		organizerEmail: text("organizer_email").notNull(),
		organizerDisplayName: text("organizer_display_name"),
		checkInRequired: bool("check_in_required").notNull(),
		checkInStatus: text("check_in_status").notNull(),
		checkedInAt: time("checked_in_at"),
		checkedOutAt: time("checked_out_at"),
		autoReleaseAt: time("auto_release_at"),
		reminderSentAt: time("reminder_sent_at"),
		cancelledAt: time("cancelled_at"),
		cancelledBy: text("cancelled_by"),
		cancellationReason: text("cancellation_reason"),
		conferenceData: json<unknown>("conference_data"),
		source: text("source").notNull().default("app"),
		sequence: integer("sequence").notNull().default(0),
		googleEventId: text("google_event_id"),
		// The calendar the event was written to, so it can be removed after a move.
		googleCalendarId: text("google_calendar_id"),
		googleEtag: text("google_etag"),
		googleLastSyncedAt: time("google_last_synced_at"),
		syncStatus: text("sync_status"),
		syncError: text("sync_error"),
		...stamps,
	},
	(t) => [
		index("res_space_status_date").on(t.spaceId, t.status, t.date),
		index("res_space_status_time").on(t.spaceId, t.status, t.startDatetime, t.endDatetime),
		index("res_place_date").on(t.placeId, t.date, t.status),
		index("res_organizer_date").on(t.organizerUserId, t.date, t.status),
		index("res_quota").on(t.createdBy, t.spaceTypeId, t.date, t.status),
		index("res_checkin").on(t.checkInStatus, t.autoReleaseAt),
		index("res_checkin_date").on(t.checkInStatus, t.date),
		index("res_date_start").on(t.date, t.startDatetime),
		uniqueIndex("res_google_event").on(t.googleEventId).where(sql`google_event_id is not null`),
	],
);

export const reservationAttendees = sqliteTable(
	"reservation_attendees",
	{
		reservationId: text("reservation_id")
			.notNull()
			.references(() => reservations.id, { onDelete: "cascade" }),
		position: integer("position").notNull(),
		userId: text("user_id"),
		email: text("email").notNull(),
		displayName: text("display_name"),
		responseStatus: text("response_status").notNull(),
		optional: bool("optional"),
	},
	(t) => [
		primaryKey({ columns: [t.reservationId, t.position] }),
		index("res_att_user").on(t.userId),
	],
);

// --------------------------------------------------- notifications, audit

export const notifications = sqliteTable(
	"notifications",
	{
		id: id(),
		userId: text("user_id").notNull(),
		userEmail: text("user_email").notNull(),
		userName: text("user_name"),
		eventType: text("event_type").notNull(),
		channel: text("channel", { enum: ["in_app", "email", "slack"] }).notNull(),
		status: text("status").notNull().default("pending"),
		subject: text("subject"),
		textPreview: text("text_preview"),
		referenceId: text("reference_id"),
		referenceType: text("reference_type"),
		context: json<Record<string, unknown>>("context"),
		error: text("error"),
		readAt: time("read_at"),
		dismissedAt: time("dismissed_at"),
		sentAt: time("sent_at"),
		...stamps,
	},
	(t) => [
		index("notifications_user_feed").on(t.userId, t.channel, t.dismissedAt, t.createdAt),
		index("notifications_status").on(t.status, t.createdAt),
		index("notifications_reference").on(t.referenceId),
	],
);

export const auditLogs = sqliteTable(
	"audit_logs",
	{
		id: id(),
		timestamp: time("timestamp").notNull(),
		actorType: text("actor_type", { enum: ["user", "system"] }).notNull(),
		actorUserId: text("actor_user_id"),
		actorEmail: text("actor_email"),
		actorName: text("actor_name"),
		action: text("action").notNull(),
		category: text("category").notNull(),
		resourceType: text("resource_type").notNull(),
		resourceId: text("resource_id"),
		resourceName: text("resource_name"),
		changes: json<unknown[]>("changes"),
		reason: text("reason"),
	},
	(t) => [
		index("audit_resource").on(t.resourceType, t.resourceId),
		index("audit_category_time").on(t.category, t.timestamp),
		index("audit_time").on(t.timestamp, t.id),
	],
);

// --------------------------------------------------------------------- ops

export const jobRuns = sqliteTable("job_runs", {
	name: text("name").primaryKey(),
	lastRunAt: time("last_run_at").notNull(),
	lastError: text("last_error"),
});
