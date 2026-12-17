import { z } from "zod";
import { StatusDefaultsSchema } from "./user-daily-status";
import { UserNotificationPreferencesSchema } from "./user-notification-preferences";

export const UserPhoneSchema = z.object({
	value: z.string(),
	/** For example "work", "mobile" or "home". */
	type: z.string().optional(),
	primary: z.boolean().optional(),
});
export type UserPhone = z.infer<typeof UserPhoneSchema>;

/**
 * - generated: initials (default)
 * - custom: an uploaded image
 * - preset: one of the built-in avatars
 */
export const AvatarTypeSchema = z.enum(["generated", "custom", "preset"]);
export type AvatarType = z.infer<typeof AvatarTypeSchema>;

export const AvatarSchema = z.object({
	type: AvatarTypeSchema.default("generated"),
	url: z.string().optional(),
	/** Only when type is "preset". */
	presetId: z.string().optional(),
});
export type Avatar = z.infer<typeof AvatarSchema>;

export const ThemeModeSchema = z.enum(["light", "dark"]);
export type ThemeMode = z.infer<typeof ThemeModeSchema>;

export const WeekStartDaySchema = z.enum(["sunday", "monday"]);
export type WeekStartDay = z.infer<typeof WeekStartDaySchema>;

/**
 * - active: can sign in
 * - suspended: blocked by an admin
 * - deleted: soft-deleted, hidden from every list
 */
export const UserStatusSchema = z.enum(["active", "suspended", "deleted"]);
export type UserStatus = z.infer<typeof UserStatusSchema>;

/**
 * Where the user record came from:
 * - access: created on first sign-in
 * - csv: created by a CSV import
 * - manual: created by an admin
 * - calendar: created for a calendar attendee
 */
export const DirectorySourceSchema = z.enum(["access", "csv", "manual", "calendar"]);
export type DirectorySource = z.infer<typeof DirectorySourceSchema>;

export const UserSchema = z.object({
	_id: z.string(),

	/** Unique among users that are not deleted; stored lowercased. */
	email: z.string().email(),
	/** Id of the user in an external directory. */
	externalId: z.string().optional(),
	directorySource: DirectorySourceSchema.optional(),

	name: z.string().optional(),
	firstName: z.string().optional(),
	lastName: z.string().optional(),
	title: z.string().optional(),
	/** Older picture URL; prefer avatar. */
	profilePicture: z.string().url().optional(),
	avatar: AvatarSchema.optional(),

	lastLoginAt: z.date().optional(),

	status: UserStatusSchema.default("active"),
	onboardingCompleted: z.boolean().default(false),

	/** First sign-in. */
	joinedAt: z.date().optional(),
	deletedAt: z.date().optional(),
	deletedBy: z.string().optional(),

	roleId: z.string().optional(),
	departmentId: z.string().optional(),
	managerId: z.string().optional(),
	costCenter: z.string().optional(),
	employeeId: z.string().optional(),
	phones: z.array(UserPhoneSchema).default([]),
	groupIds: z.array(z.string()).default([]),
	/** Users this user follows (the "Following" scope of Who's In). */
	followedUserIds: z.array(z.string()).default([]),
	primaryGroupId: z.string().nullable().optional(),

	themeMode: ThemeModeSchema.optional(),
	weekStartDay: WeekStartDaySchema.optional(),

	favorites: z
		.object({
			/** Usually a floor. */
			placeId: z.string().optional(),
			spaceId: z.string().optional(),
		})
		.optional(),

	/** Default status for each day of the week. */
	statusDefaults: StatusDefaultsSchema.optional(),

	/**
	 * Most active reservations per day as organizer, by space type id.
	 * A missing key means unlimited; 0 means the type cannot be booked.
	 */
	booking_allowances: z.record(z.string(), z.number().int().nonnegative()).optional(),

	/** The user's site: their timezone and default location. */
	assignedSiteId: z.string().optional(),
	/** Default building within the site. */
	assignedBuildingId: z.string().optional(),

	notificationPreferences: UserNotificationPreferencesSchema.optional(),

	createdAt: z.date(),
	updatedAt: z.date(),
});
export type User = z.infer<typeof UserSchema>;

export const CreateUserSchema = UserSchema.omit({
	_id: true,
	createdAt: true,
	updatedAt: true,
}).extend({
	phones: z.array(UserPhoneSchema).optional(),
	groupIds: z.array(z.string()).optional(),
	followedUserIds: z.array(z.string()).optional(),
	status: UserStatusSchema.optional(),
	onboardingCompleted: z.boolean().optional(),
});
export type CreateUserInput = z.infer<typeof CreateUserSchema>;

export const UpdateUserSchema = CreateUserSchema.partial();
export type UpdateUserInput = z.infer<typeof UpdateUserSchema>;

/** Lightweight version for lists and rosters. */
export const UserSummarySchema = z.object({
	_id: z.string(),
	email: z.string().email(),
	name: z.string().optional(),
	firstName: z.string().optional(),
	lastName: z.string().optional(),
	profilePicture: z.string().url().optional(),
	avatar: AvatarSchema.optional(),
});
export type UserSummary = z.infer<typeof UserSummarySchema>;
