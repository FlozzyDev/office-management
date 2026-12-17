import { type BookingPolicyFields, mergeBookingPolicies } from "@app/core-domain";
import type { Db } from "../db";
import { placeRepository } from "../repos/places";
import { spaceTypeRepository } from "../repos/space-types";
import { spaceRepository } from "../repos/spaces";

/**
 * The booking policy of a space. Three layers, the most specific wins per
 * field: the space type, the building's policy for that type, then the
 * space's own custom policy.
 */
export async function resolveBookingPolicy(
	db: Db,
	spaceId: string,
): Promise<Required<BookingPolicyFields>> {
	const space = await spaceRepository.getById(db, spaceId);
	if (!space) throw new Error(`Space not found: ${spaceId}`);

	const [spaceType, floor] = await Promise.all([
		spaceTypeRepository.getById(db, space.space_type_id),
		placeRepository.getById(db, space.place_id),
	]);
	if (!spaceType) throw new Error(`SpaceType not found: ${space.space_type_id}`);
	if (!floor || floor.type !== "Floor") throw new Error(`Floor not found: ${space.place_id}`);
	if (!floor.parent_id) throw new Error(`Floor has no parent building: ${floor._id}`);

	const building = await placeRepository.getById(db, floor.parent_id);
	if (!building || building.type !== "Building")
		throw new Error(`Building not found: ${floor.parent_id}`);

	return mergeBookingPolicies(
		spaceType.booking_policy,
		building.space_type_policies?.[space.space_type_id],
		space.booking_policy,
	);
}
