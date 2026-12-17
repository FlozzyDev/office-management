import type { Permission } from "@app/core-domain";
import { eq } from "drizzle-orm";
import type { Actor } from "../src/auth/middleware";
import { ensureBaseData } from "../src/db/bootstrap";
import { syncLibrary } from "../src/db/library";
import { roles, users } from "../src/db/schema";
import type { Job } from "../src/jobs/queue";
import type { Deps } from "../src/services/reservations/effects";
import { api, db, json } from "./helpers";
import { spyEnv } from "./notification-fixtures";

export const MEMBER = "member@example.com";
export const ADMIN_TZ = "America/Boise";

export interface Tree {
	site: any;
	building: any;
	floor: any;
}

/** One site, one building, one floor, created through the API as the owner. */
export async function seedTree(timezone: string = ADMIN_TZ): Promise<Tree> {
	const site = await json(
		await api("/api/places", {
			body: {
				name: "HQ",
				type: "Site",
				parent_id: null,
				working_hours_config: { timezone, inherits: false },
			},
		}),
	);
	const building = await json(
		await api("/api/places", { body: { name: "North", type: "Building", parent_id: site._id } }),
	);
	const floor = await json(
		await api("/api/places", { body: { name: "1", type: "Floor", parent_id: building._id } }),
	);
	return { site, building, floor };
}

/** Signs a user in once so the row exists, and returns it. */
export async function seedUser(email: string): Promise<{ _id: string; email: string }> {
	return (await json(await api("/api/me", { as: email }))).user;
}

export const DESK_TYPE = "000000000000000000000001";
export const ROOM_TYPE = "000000000000000000000003";
export const AOI_TYPE = "000000000000000000000006";

/** One space on a floor, created through the API as the owner. */
export async function seedSpace(
	floorId: string,
	overrides: Record<string, unknown> = {},
): Promise<any> {
	return json(
		await api("/api/spaces", {
			body: { place_id: floorId, space_type_id: DESK_TYPE, ...overrides },
		}),
	);
}

export async function seedAmenity(name: string): Promise<any> {
	return json(await api("/api/amenities", { body: { name } }));
}

export async function seedSpaceGroup(
	floorId: string,
	name: string,
	overrides: Record<string, unknown> = {},
): Promise<any> {
	return json(await api("/api/space-groups", { body: { place_id: floorId, name, ...overrides } }));
}

/** Base data plus the whole map library, loaded straight into the database. */
export async function seedLibrary() {
	await ensureBaseData(db);
	return syncLibrary(db);
}

// ------------------------------------------------------------ reservations

/** Every day open, so tests do not depend on what weekday it is. */
export function openEveryDay(start = "08:00", end = "18:00") {
	const day = { isOpen: true, start, end };
	return {
		sunday: day,
		monday: day,
		tuesday: day,
		wednesday: day,
		thursday: day,
		friday: day,
		saturday: day,
	};
}

export interface Office extends Tree {
	desk: any;
	room: any;
}

/** A site open every day, with one desk and one meeting room on its floor. */
export async function seedOffice(
	timezone: string = ADMIN_TZ,
	hours: { start?: string; end?: string } = {},
): Promise<Office> {
	const site = await json(
		await api("/api/places", {
			body: {
				name: "HQ",
				type: "Site",
				parent_id: null,
				working_hours_config: {
					timezone,
					inherits: false,
					schedule: openEveryDay(hours.start, hours.end),
					exceptions: [],
				},
			},
		}),
	);
	const building = await json(
		await api("/api/places", { body: { name: "North", type: "Building", parent_id: site._id } }),
	);
	const floor = await json(
		await api("/api/places", { body: { name: "1", type: "Floor", parent_id: building._id } }),
	);
	const desk = await seedSpace(floor._id, { label: "D1" });
	const room = await seedSpace(floor._id, { space_type_id: ROOM_TYPE, label: "R1" });
	return { site, building, floor, desk, room };
}

/** Another floor in the same building. */
export async function seedFloor(buildingId: string, name = "2"): Promise<any> {
	return json(await api("/api/places", { body: { name, type: "Floor", parent_id: buildingId } }));
}

export function bookDesk(spaceId: string, date: string, as?: string, extra: object = {}) {
	return api("/api/reservations", {
		as,
		body: { space_id: spaceId, is_all_day: true, date, ...extra },
	});
}

export function bookRoom(
	spaceId: string,
	start: Date,
	minutes: number,
	date: string,
	as?: string,
	extra: object = {},
) {
	return api("/api/reservations", {
		as,
		body: {
			space_id: spaceId,
			is_all_day: false,
			date,
			start_datetime: start.toISOString(),
			end_datetime: new Date(start.getTime() + minutes * 60_000).toISOString(),
			...extra,
		},
	});
}

/** The actor the middleware would build for this user. */
export async function actorFor(email: string): Promise<Actor> {
	const { _id } = await seedUser(email);
	const [user] = await db.select().from(users).where(eq(users.id, _id));
	const [role] = user?.roleId ? await db.select().from(roles).where(eq(roles.id, user.roleId)) : [];
	return {
		user: user as Actor["user"],
		role: role ?? null,
		permissions: new Set((role?.permissions ?? []) as Permission[]),
	};
}

/** Booking dependencies whose queue records jobs and whose deferred work can be awaited. */
export function bookingDeps(): Deps & { jobs: Job[]; settle(): Promise<void> } {
	const { env: spied, jobs } = spyEnv();
	const pending: Promise<unknown>[] = [];
	return {
		db,
		env: spied,
		jobs,
		defer: (work) => {
			pending.push(work);
		},
		async settle() {
			while (pending.length > 0) await pending.pop();
		},
	};
}
