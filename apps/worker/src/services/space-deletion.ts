import type { Space } from "@app/core-domain";
import type { Db } from "../db";
import {
	cancelReservationsForSpaces,
	futureReservationsForSpaces,
} from "../repos/reservations-hooks";
import { spaceRepository } from "../repos/spaces";
import type { NotifyDeps } from "./notify";
import { notifySpaceDeleted } from "./reservations/space-deleted";

export interface SpaceDeletionAffectedUser {
	userId: string;
	email: string;
	count: number;
}

export interface SpaceDeletionResult {
	deleted: boolean;
	cancelledCount: number;
	affectedUsers: SpaceDeletionAffectedUser[];
}

export interface SpaceDeletionImpact {
	spaceId: string;
	spaceLabel: string;
	activeReservations: number;
	/** Organizers of those reservations, calendar-synced ones left out */
	affectedUserIds: string[];
	hasGoogleSync: boolean;
}

export interface FloorDeletionImpact {
	spaces: SpaceDeletionImpact[];
	/** Ids that are not a space of the floor */
	notFound: string[];
	totals: {
		spaces: number;
		activeReservations: number;
		affectedUsers: number;
		googleSyncedSpaces: number;
	};
}

type FutureReservation = Awaited<ReturnType<typeof futureReservationsForSpaces>>[number];

function collectAffectedUsers(reservations: FutureReservation[]): SpaceDeletionAffectedUser[] {
	const users = new Map<string, SpaceDeletionAffectedUser>();
	for (const reservation of reservations) {
		if (reservation.source === "google_calendar") continue;
		const existing = users.get(reservation.organizerUserId);
		if (existing) existing.count++;
		else
			users.set(reservation.organizerUserId, {
				userId: reservation.organizerUserId,
				email: reservation.organizerEmail,
				count: 1,
			});
	}
	return [...users.values()];
}

function impactOf(space: Space, reservations: FutureReservation[]): SpaceDeletionImpact {
	return {
		spaceId: space._id,
		spaceLabel: space.label,
		activeReservations: reservations.length,
		affectedUserIds: collectAffectedUsers(reservations).map((u) => u.userId),
		hasGoogleSync: Boolean(space.google_calendar_sync?.enabled),
	};
}

/**
 * Deletes a space: the space goes first so nothing new can be booked on it,
 * then its future reservations are cancelled. Returns who lost bookings;
 * with `notify`, they are told.
 */
export async function deleteSpaceCascade(
	db: Db,
	space: Space,
	deletedBy: string,
	notify?: NotifyDeps,
): Promise<SpaceDeletionResult> {
	const future = await futureReservationsForSpaces(db, [space._id]);
	const affectedUsers = collectAffectedUsers(future);
	const { deleted } = await spaceRepository.delete(db, space._id, deletedBy);
	if (!deleted) return { deleted: false, cancelledCount: 0, affectedUsers: [] };
	const cancelledCount = await cancelReservationsForSpaces(
		db,
		[space._id],
		"space_deleted",
		deletedBy,
	);
	if (notify) {
		await notifySpaceDeleted(notify, [
			{ name: space.name ?? space.label, reservationIds: future.map((r) => r.id) },
		]);
	}
	return { deleted, cancelledCount, affectedUsers };
}

export async function getSpaceDeletionImpact(db: Db, space: Space): Promise<SpaceDeletionImpact> {
	return impactOf(space, await futureReservationsForSpaces(db, [space._id]));
}

/** What deleting a set of spaces of one floor would touch. */
export async function getFloorDeletionImpact(
	db: Db,
	floorId: string,
	spaceIds: string[],
): Promise<FloorDeletionImpact> {
	const wanted = [...new Set(spaceIds)];
	const onFloor = new Map((await spaceRepository.getByPlaceId(db, floorId)).map((s) => [s._id, s]));
	const found = wanted.filter((id) => onFloor.has(id));
	const reservations = await futureReservationsForSpaces(db, found);
	const spaces = found.map((id) =>
		impactOf(
			onFloor.get(id) as Space,
			reservations.filter((r) => r.spaceId === id),
		),
	);
	return {
		spaces,
		notFound: wanted.filter((id) => !onFloor.has(id)),
		totals: {
			spaces: spaces.length,
			activeReservations: reservations.length,
			affectedUsers: new Set(spaces.flatMap((s) => s.affectedUserIds)).size,
			googleSyncedSpaces: spaces.filter((s) => s.hasGoogleSync).length,
		},
	};
}
