import type { Reservation, User } from "@app/core-domain";
import type { Db } from "../../db";
import { placeRepository } from "../../repos/places";
import { type AdminFilters, reservationRepository } from "../../repos/reservations";
import { checkSpaceCapacity } from "../../repos/reservations/capacity";
import { spaceRepository } from "../../repos/spaces";
import { userRepository } from "../../repos/users";
import { resolveBookingPolicy } from "../policy";
import type { Policy } from "./schedule";

type Avatar = User["avatar"];

export type ReservationView = Reservation & {
	organizer: Reservation["organizer"] & { avatar?: Avatar };
	attendees?: (NonNullable<Reservation["attendees"]>[number] & { avatar?: Avatar })[];
	created_by_user?: { user_id: string; display_name?: string; email: string; avatar?: Avatar };
	place_name?: string;
	space_label?: string;
	space_name?: string;
	check_in_window_minutes?: number;
};

function nameOf(user: User): string {
	if (user.name) return user.name;
	const full = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
	return full || user.email;
}

/** Current names, emails and avatars for organizers, attendees and creators. */
export async function withPeople(db: Db, list: Reservation[]): Promise<ReservationView[]> {
	const ids = new Set<string>();
	for (const r of list) {
		ids.add(r.organizer.user_id);
		ids.add(r.created_by);
		for (const a of r.attendees ?? []) if (a.user_id) ids.add(a.user_id);
	}
	const users = new Map((await userRepository.getByIds(db, [...ids])).map((u) => [u._id, u]));
	return list.map((r) => {
		const organizer = users.get(r.organizer.user_id);
		const creator = r.created_by !== r.organizer.user_id ? users.get(r.created_by) : undefined;
		return {
			...r,
			organizer: organizer
				? {
						...r.organizer,
						display_name: nameOf(organizer),
						email: organizer.email,
						avatar: organizer.avatar,
					}
				: r.organizer,
			attendees: r.attendees?.map((a) => {
				const user = a.user_id ? users.get(a.user_id) : undefined;
				return user
					? { ...a, display_name: nameOf(user), email: user.email, avatar: user.avatar }
					: a;
			}),
			created_by_user: creator
				? {
						user_id: creator._id,
						display_name: nameOf(creator),
						email: creator.email,
						avatar: creator.avatar,
					}
				: undefined,
		};
	});
}

/** Floor and space names plus the check-in window each booking actually has. */
export async function withCheckInContext(
	db: Db,
	list: ReservationView[],
): Promise<ReservationView[]> {
	const spaceIds = [...new Set(list.map((r) => r.space_id))];
	const spaces = await spaceRepository.getByIds(db, spaceIds);
	const spaceById = new Map(spaces.map((s) => [s._id, s]));
	const floors = await placeRepository.getByIds(db, [...new Set(list.map((r) => r.place_id))]);
	const floorName = new Map(floors.map((p) => [p._id, p.name]));
	const windows = new Map<string, number>();
	for (const space of spaces) {
		try {
			windows.set(space._id, (await resolveBookingPolicy(db, space._id)).check_in_window_minutes);
		} catch {
			// A space whose floor or building is gone falls back to the client's default.
		}
	}
	return list.map((r) => {
		const space = spaceById.get(r.space_id);
		return {
			...r,
			place_name: floorName.get(r.place_id),
			space_label: space?.label,
			space_name: space?.name,
			check_in_window_minutes: windows.get(r.space_id),
		};
	});
}

export interface SpaceAvailability {
	reservations: ReservationView[];
	policy: Policy;
	slots: { total: number; used: number; open: number };
}

export async function getSpaceAvailability(
	db: Db,
	spaceId: string,
	date: string,
	range?: { start: Date; end: Date },
): Promise<SpaceAvailability> {
	const [list, policy, capacity] = await Promise.all([
		reservationRepository.getBySpaceId(db, spaceId, { date }),
		resolveBookingPolicy(db, spaceId),
		checkSpaceCapacity(db, spaceId, {
			windows: [
				range
					? { date, isAllDay: false, startDatetime: range.start, endDatetime: range.end }
					: { date, isAllDay: true },
			],
		}),
	]);
	const window = capacity.windows[0];
	return {
		reservations: await withPeople(db, list),
		policy,
		slots: { total: capacity.slots, used: window?.used ?? 0, open: window?.open ?? capacity.slots },
	};
}

/** The floors under a site, building or floor. */
export async function floorsUnder(db: Db, placeId: string): Promise<string[]> {
	const place = await placeRepository.getById(db, placeId);
	if (!place) return [];
	if (place.type === "Floor") return [place._id];
	const children = await placeRepository.getChildren(db, place._id);
	if (place.type === "Building")
		return children.filter((p) => p.type === "Floor").map((p) => p._id);
	const floors = await placeRepository.getChildrenByParentIds(
		db,
		children.map((p) => p._id),
	);
	return floors.filter((p) => p.type === "Floor").map((p) => p._id);
}

export interface AdminListQuery {
	date_from?: string;
	date_to?: string;
	status?: string;
	space_type_id?: string;
	place_id?: string;
	user_id?: string;
	order?: "asc" | "desc";
	limit?: number;
	cursor?: string;
}

export async function adminList(db: Db, query: AdminListQuery) {
	const filters: AdminFilters = {
		dateFrom: query.date_from,
		dateTo: query.date_to,
		statuses: query.status
			?.split(",")
			.map((s) => s.trim())
			.filter(Boolean),
		spaceTypeId: query.space_type_id,
		userId: query.user_id,
	};
	if (query.place_id) {
		filters.floorIds = await floorsUnder(db, query.place_id);
		if (filters.floorIds.length === 0) {
			return { reservations: [], nextCursor: null, hasMore: false, total: 0 };
		}
	}
	const limit = Math.min(Math.max(query.limit ?? 50, 1), 200);
	const split = query.cursor?.lastIndexOf("_") ?? -1;
	const after =
		query.cursor && split > 0
			? { date: query.cursor.slice(0, split), id: query.cursor.slice(split + 1) }
			: undefined;
	const [page, total] = await Promise.all([
		reservationRepository.adminQuery(db, filters, {
			limit,
			after,
			descending: query.order === "desc",
		}),
		reservationRepository.adminCount(db, filters),
	]);
	const last = page.reservations[page.reservations.length - 1];
	return {
		reservations: await withPeople(db, page.reservations),
		nextCursor: page.hasMore && last ? `${last.date}_${last._id}` : null,
		hasMore: page.hasMore,
		total,
	};
}
