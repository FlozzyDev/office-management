import { DEFAULT_ROLE_PERMISSIONS, type Permission } from "@app/core-domain";
import { sql } from "drizzle-orm";
import type { Db } from "./index";
import { roles, settings, spaceTypes } from "./schema";

// Fixed ids so library art and seed maps can refer to space types by id.
export const SPACE_TYPE_IDS = {
	desk: "000000000000000000000001",
	spot: "000000000000000000000002",
	meetingRoom: "000000000000000000000003",
	office: "000000000000000000000004",
	parkingSpace: "000000000000000000000005",
	areaOfInterest: "000000000000000000000006",
} as const;

const SPACE_TYPES = [
	{
		id: SPACE_TYPE_IDS.desk,
		name: "Desk",
		prefix: "D",
		category: "workspace",
		description: "Reservable desk",
		single: true,
		reservable: true,
		min: 60,
	},
	{
		id: SPACE_TYPE_IDS.spot,
		name: "Spot",
		prefix: "S",
		category: "spot",
		description: "Generic reservable spot",
		single: true,
		reservable: true,
		min: 15,
	},
	{
		id: SPACE_TYPE_IDS.meetingRoom,
		name: "Meeting Room",
		prefix: "MR",
		category: "room",
		description: "Conference room for team meetings",
		single: false,
		reservable: true,
		min: 15,
	},
	{
		id: SPACE_TYPE_IDS.office,
		name: "Office",
		prefix: "O",
		category: "office",
		description: "Private office",
		single: true,
		reservable: true,
		min: 60,
	},
	{
		id: SPACE_TYPE_IDS.parkingSpace,
		name: "Parking Space",
		prefix: "P",
		category: "parking",
		description: "Reserved parking spot",
		single: true,
		reservable: true,
		min: 60,
	},
	{
		id: SPACE_TYPE_IDS.areaOfInterest,
		name: "Area of Interest",
		prefix: "AOI",
		category: "aoi",
		description: "Non-reservable area such as a kitchen or lounge",
		single: false,
		reservable: false,
		min: null,
	},
] as const;

const ROLES: {
	name: string;
	description: string;
	permissions: Permission[];
	isDefault?: boolean;
	isOwner?: boolean;
}[] = [
	{
		name: "Owner",
		description: "Full access, including owner-only actions",
		permissions: DEFAULT_ROLE_PERMISSIONS.owner,
		isOwner: true,
	},
	{
		name: "Organization Admin",
		description: "Full administrative access",
		permissions: DEFAULT_ROLE_PERMISSIONS.organizationAdmin,
	},
	{
		name: "Site Manager",
		description: "Manage places, spaces, users and reservations",
		permissions: DEFAULT_ROLE_PERMISSIONS.siteManager,
	},
	{
		name: "Member",
		description: "Can book spaces and view maps",
		permissions: DEFAULT_ROLE_PERMISSIONS.member,
		isDefault: true,
	},
	{
		name: "Visitor",
		description: "Can book spaces and view maps, no user directory",
		permissions: DEFAULT_ROLE_PERMISSIONS.visitor,
	},
];

// Creates the rows every install needs: the settings row, the system roles and
// the six space types. Safe to call repeatedly.
export async function ensureBaseData(db: Db, timezone?: string): Promise<void> {
	await db
		.insert(settings)
		.values({ id: 1, timezone: timezone ?? "UTC" })
		.onConflictDoNothing();
	const existing = await db.select({ name: roles.name }).from(roles);
	const have = new Set(existing.map((r) => r.name.toLowerCase()));
	const missing = ROLES.filter((r) => !have.has(r.name.toLowerCase()));
	if (missing.length > 0) {
		await db.insert(roles).values(
			missing.map((r) => ({
				name: r.name,
				description: r.description,
				permissions: r.permissions,
				isSystem: true,
				isDefault: r.isDefault ?? false,
				isOwner: r.isOwner ?? false,
			})),
		);
	}
	await db
		.insert(spaceTypes)
		.values(
			SPACE_TYPES.map((t) => ({
				id: t.id,
				name: t.name,
				prefix: t.prefix,
				category: t.category,
				description: t.description,
				isSingleCapacity: t.single,
				isReservableDefault: t.reservable,
				bookingPolicy: t.min
					? {
							allowed_booking_modes: "both",
							min_duration_minutes: t.min,
							max_duration_minutes: 480,
						}
					: null,
			})),
		)
		.onConflictDoUpdate({ target: spaceTypes.id, set: { name: sql`excluded.name` } });
}
