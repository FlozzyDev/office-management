import {
	DEFAULT_ORG_NOTIFICATION_CONFIG,
	DEFAULT_USER_NOTIFICATION_PREFERENCES,
	type OrgNotificationConfig,
	OrgNotificationConfigSchema,
	type UserNotificationPreferences,
	UserNotificationPreferencesSchema,
} from "@app/core-domain";
import { and, desc, eq, isNull, lt, or, sql } from "drizzle-orm";
import type { Db } from "../db";
import { ensureBaseData } from "../db/bootstrap";
import { notifications, places, settings, spaceTypes, spaces, users } from "../db/schema";
import { decodeCursor, encodeCursor } from "../lib/cursor";
import { inList } from "../lib/sql";

type Row = typeof notifications.$inferSelect;
export type NotificationInsert = typeof notifications.$inferInsert;
export type NotificationRow = Row;
export type Channel = Row["channel"];

export interface NotificationRecord {
	_id: string;
	userId: string;
	userEmail: string;
	userName?: string;
	eventType: string;
	channel: Channel;
	status: string;
	subject?: string;
	textPreview?: string;
	referenceId?: string;
	referenceType?: string;
	context?: Record<string, unknown>;
	error?: string;
	readAt?: Date;
	dismissedAt?: Date;
	sentAt?: Date;
	createdAt: Date;
	updatedAt: Date;
}

function toNotification(row: Row): NotificationRecord {
	return {
		_id: row.id,
		userId: row.userId,
		userEmail: row.userEmail,
		userName: row.userName ?? undefined,
		eventType: row.eventType,
		channel: row.channel,
		status: row.status,
		subject: row.subject ?? undefined,
		textPreview: row.textPreview ?? undefined,
		referenceId: row.referenceId ?? undefined,
		referenceType: row.referenceType ?? undefined,
		context: row.context ?? undefined,
		error: row.error ?? undefined,
		readAt: row.readAt ?? undefined,
		dismissedAt: row.dismissedAt ?? undefined,
		sentAt: row.sentAt ?? undefined,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

const inbox = (userId: string) =>
	and(
		eq(notifications.userId, userId),
		eq(notifications.channel, "in_app"),
		isNull(notifications.dismissedAt),
	);

export const notificationRepository = {
	async createMany(db: Db, rows: NotificationInsert[]): Promise<void> {
		const [first, ...rest] = rows.map((row) => db.insert(notifications).values(row));
		if (first) await db.batch([first, ...rest]);
	},

	async getById(db: Db, id: string): Promise<NotificationRecord | null> {
		const [row] = await db.select().from(notifications).where(eq(notifications.id, id)).limit(1);
		return row ? toNotification(row) : null;
	},

	async getInAppByUserId(
		db: Db,
		userId: string,
		options: { limit?: number; cursor?: string; unreadOnly?: boolean } = {},
	): Promise<{ notifications: NotificationRecord[]; nextCursor: string | null }> {
		const limit = options.limit ?? 20;
		const after = decodeCursor<{ t: number; id: string }>(options.cursor);
		const rows = await db
			.select()
			.from(notifications)
			.where(
				and(
					inbox(userId),
					options.unreadOnly ? isNull(notifications.readAt) : undefined,
					after
						? or(
								lt(notifications.createdAt, new Date(after.t)),
								and(eq(notifications.createdAt, new Date(after.t)), lt(notifications.id, after.id)),
							)
						: undefined,
				),
			)
			.orderBy(desc(notifications.createdAt), desc(notifications.id))
			.limit(limit + 1);
		const page = rows.slice(0, limit);
		const last = page[page.length - 1];
		return {
			notifications: page.map(toNotification),
			nextCursor:
				rows.length > limit && last
					? encodeCursor({ t: last.createdAt.getTime(), id: last.id })
					: null,
		};
	},

	async countUnread(db: Db, userId: string): Promise<number> {
		const [row] = await db
			.select({ n: sql<number>`count(*)` })
			.from(notifications)
			.where(and(inbox(userId), isNull(notifications.readAt)));
		return row?.n ?? 0;
	},

	/** Only the owner's own in-app rows match. */
	async markAsRead(db: Db, userId: string, id: string): Promise<boolean> {
		const rows = await db
			.update(notifications)
			.set({ readAt: sql`coalesce(${notifications.readAt}, ${Date.now()})` })
			.where(and(eq(notifications.id, id), inbox(userId)))
			.returning({ id: notifications.id });
		return rows.length > 0;
	},

	async markAllAsRead(db: Db, userId: string): Promise<number> {
		const rows = await db
			.update(notifications)
			.set({ readAt: new Date() })
			.where(and(inbox(userId), isNull(notifications.readAt)))
			.returning({ id: notifications.id });
		return rows.length;
	},

	async dismiss(db: Db, userId: string, id: string): Promise<boolean> {
		const rows = await db
			.update(notifications)
			.set({ dismissedAt: new Date() })
			.where(and(eq(notifications.id, id), inbox(userId)))
			.returning({ id: notifications.id });
		return rows.length > 0;
	},

	/** Moves a pending row to "sending". Only one caller gets the row back. */
	async claim(db: Db, id: string): Promise<NotificationRow | null> {
		const [row] = await db
			.update(notifications)
			.set({ status: "sending" })
			.where(and(eq(notifications.id, id), eq(notifications.status, "pending")))
			.returning();
		return row ?? null;
	},

	async markSent(db: Db, id: string): Promise<void> {
		await db
			.update(notifications)
			.set({ status: "sent", sentAt: new Date(), error: null })
			.where(eq(notifications.id, id));
	},

	async markFailed(db: Db, id: string, error: string): Promise<void> {
		await db
			.update(notifications)
			.set({ status: "failed", error: error.slice(0, 500) })
			.where(eq(notifications.id, id));
	},

	/** Puts a claimed row back so a later attempt can claim it again. */
	async release(db: Db, id: string, error: string): Promise<void> {
		await db
			.update(notifications)
			.set({ status: "pending", error: error.slice(0, 500) })
			.where(and(eq(notifications.id, id), eq(notifications.status, "sending")));
	},

	async deleteOlderThan(db: Db, cutoff: Date): Promise<void> {
		await db.delete(notifications).where(lt(notifications.createdAt, cutoff));
	},
};

function parseOrgConfig(raw: unknown): OrgNotificationConfig {
	const parsed = OrgNotificationConfigSchema.safeParse(raw ?? {});
	return parsed.success ? parsed.data : DEFAULT_ORG_NOTIFICATION_CONFIG;
}

function parseUserPreferences(raw: unknown): UserNotificationPreferences {
	const parsed = UserNotificationPreferencesSchema.safeParse(raw ?? {});
	return parsed.success ? parsed.data : DEFAULT_USER_NOTIFICATION_PREFERENCES;
}

export interface OrgForNotifications {
	name: string;
	logoUrl: string | null;
	timezone: string;
	config: OrgNotificationConfig;
}

export const notificationSettingsRepository = {
	async getOrg(db: Db): Promise<OrgForNotifications> {
		let [row] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
		if (!row) {
			await ensureBaseData(db);
			[row] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
		}
		return {
			name: row?.name ?? "Office Management",
			logoUrl: row?.logoUrl ?? null,
			timezone: row?.timezone ?? "UTC",
			config: parseOrgConfig(row?.notificationConfig),
		};
	},

	async updateOrgConfig(db: Db, config: OrgNotificationConfig): Promise<OrgNotificationConfig> {
		await this.getOrg(db);
		await db.update(settings).set({ notificationConfig: config }).where(eq(settings.id, 1));
		return config;
	},

	async getUserPreferences(db: Db, userId: string): Promise<UserNotificationPreferences> {
		const [row] = await db
			.select({ prefs: users.notificationPreferences })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);
		return parseUserPreferences(row?.prefs);
	},

	async updateUserPreferences(
		db: Db,
		userId: string,
		prefs: UserNotificationPreferences,
	): Promise<UserNotificationPreferences> {
		await db.update(users).set({ notificationPreferences: prefs }).where(eq(users.id, userId));
		return prefs;
	},
};

export interface Recipient {
	id: string;
	email: string;
	name: string | null;
	slackUserId: string | null;
	preferences: UserNotificationPreferences;
}

export interface SpaceLocation {
	spaceId: string;
	spaceName: string;
	spaceLabel: string;
	spaceTypeName: string | null;
	floorId: string;
	floorName: string;
	buildingName: string | null;
	siteName: string | null;
	timezone: string | null;
}

type PlaceRow = typeof places.$inferSelect;

const placeTimezone = (place: PlaceRow | undefined) =>
	(place?.workingHoursConfig as { timezone?: string } | null)?.timezone;

async function placeById(db: Db, id: string | null | undefined): Promise<PlaceRow | undefined> {
	if (!id) return undefined;
	const [row] = await db.select().from(places).where(eq(places.id, id)).limit(1);
	return row;
}

// Deleted rows are read too: a booking is still described after its space is removed.
export const notificationLookups = {
	/** Active people who can be notified. Calendar placeholders are left out. */
	async recipients(db: Db, userIds: string[]): Promise<Map<string, Recipient>> {
		const out = new Map<string, Recipient>();
		if (userIds.length === 0) return out;
		const rows = await db
			.select()
			.from(users)
			.where(and(inList(users.id, userIds), eq(users.status, "active")));
		for (const row of rows) {
			if (row.directorySource === "calendar") continue;
			out.set(row.id, {
				id: row.id,
				email: row.email,
				name: row.name,
				slackUserId: row.slackUserId,
				preferences: parseUserPreferences(row.notificationPreferences),
			});
		}
		return out;
	},

	async userName(db: Db, userId: string): Promise<string | null> {
		const [row] = await db
			.select({ name: users.name, email: users.email })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);
		return row ? row.name || row.email : null;
	},

	async slackUserId(db: Db, userId: string): Promise<string | null> {
		const [row] = await db
			.select({ slackUserId: users.slackUserId })
			.from(users)
			.where(eq(users.id, userId))
			.limit(1);
		return row?.slackUserId ?? null;
	},

	async setSlackUserId(db: Db, userId: string, slackUserId: string): Promise<void> {
		await db.update(users).set({ slackUserId }).where(eq(users.id, userId));
	},

	/** The space with its floor, building and site names and the place's timezone. */
	async spaceLocation(db: Db, spaceId: string, placeId: string): Promise<SpaceLocation | null> {
		const [space] = await db
			.select({
				id: spaces.id,
				name: spaces.name,
				label: spaces.label,
				placeId: spaces.placeId,
				typeName: spaceTypes.name,
			})
			.from(spaces)
			.leftJoin(spaceTypes, eq(spaceTypes.id, spaces.spaceTypeId))
			.where(eq(spaces.id, spaceId))
			.limit(1);
		const floor = await placeById(db, space?.placeId ?? placeId);
		if (!floor) return null;
		const building = await placeById(db, floor.parentId);
		const site = await placeById(db, building?.parentId);
		return {
			spaceId,
			spaceName: space?.name || space?.label || "Space",
			spaceLabel: space?.label ?? space?.name ?? "Space",
			spaceTypeName: space?.typeName ?? null,
			floorId: floor.id,
			floorName: floor.name,
			buildingName: building?.name ?? null,
			siteName: site?.name ?? null,
			timezone: placeTimezone(floor) ?? placeTimezone(building) ?? placeTimezone(site) ?? null,
		};
	},
};
