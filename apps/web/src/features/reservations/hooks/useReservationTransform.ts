import type { ReservationCardData } from "@/components/reservations";
import { usePlaces, useSpaceTypes } from "@/hooks";
import { spacesApi } from "@/lib/api";
import type { Place, Reservation, Space, SpaceType } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

export interface PlaceMap {
	sites: Map<string, Place>;
	floors: Map<string, Place>;
	buildings: Map<string, Place>;
}

export interface TransformResult {
	/** Transformed reservations with enriched location/creator data */
	transformedReservations: ReservationCardData[];
	/** Place hierarchy lookup map */
	placeMap: PlaceMap;
	/** All places from the hook */
	places: Place[];
	/** All space types from the hook */
	spaceTypes: SpaceType[];
}

/**
 * Transforms raw API reservations into ReservationCardData with enriched
 * location hierarchy. User data (names, avatars) is already enriched
 * by the API at response time.
 */
export function useReservationTransform(rawReservations: Reservation[]): TransformResult {
	const { places } = usePlaces();
	const { spaceTypes } = useSpaceTypes();

	const { data: spaces = [] } = useQuery({
		queryKey: ["spaces"],
		queryFn: spacesApi.list,
		staleTime: 5 * 60 * 1000, // 5 minutes
		gcTime: 10 * 60 * 1000, // 10 minutes
	});

	// ============================================
	// LOOKUP MAPS
	// ============================================

	const placeMap = useMemo((): PlaceMap => {
		const floors = new Map<string, Place>();
		const buildings = new Map<string, Place>();
		const sites = new Map<string, Place>();
		for (const place of places) {
			if (place.type === "Floor") {
				floors.set(place._id, place);
			} else if (place.type === "Building") {
				buildings.set(place._id, place);
			} else if (place.type === "Site") {
				sites.set(place._id, place);
			}
		}
		return { sites, floors, buildings };
	}, [places]);

	const spaceMap = useMemo(() => {
		const map = new Map<string, Space>();
		for (const space of spaces) {
			map.set(space._id, space);
		}
		return map;
	}, [spaces]);

	const spaceTypeMap = useMemo(() => {
		const map = new Map<string, SpaceType>();
		for (const st of spaceTypes) {
			map.set(st._id, st);
		}
		return map;
	}, [spaceTypes]);

	// ============================================
	// TRANSFORM RESERVATIONS
	// ============================================

	const transformedReservations = useMemo((): ReservationCardData[] => {
		return rawReservations.map((res: Reservation) => {
			const space = spaceMap.get(res.space_id);
			const floor = space ? placeMap.floors.get(space.place_id) : undefined;
			const building = floor?.parent_id ? placeMap.buildings.get(floor.parent_id) : undefined;
			const spaceType = space?.space_type_id ? spaceTypeMap.get(space.space_type_id) : undefined;

			return {
				_id: res._id,
				title: res.title,
				date: res.date,
				start_datetime: res.start_datetime,
				end_datetime: res.end_datetime,
				is_all_day: res.is_all_day,
				status: res.status as "confirmed" | "tentative" | "cancelled",
				check_in_status: res.check_in_status,
				organizer: res.organizer,
				created_by: res.created_by,
				created_by_user: res.created_by_user,
				created_at: res.created_at,
				source: res.source,
				checked_in_at: res.checked_in_at,
				checked_out_at: res.checked_out_at,
				attendees: res.attendees,
				space: {
					_id: res.space_id,
					name: space?.name ?? "Space",
					label: space?.label,
					space_type_id: space?.space_type_id,
					capacity: space?.capacity,
				},
				spaceType: spaceType
					? { _id: spaceType._id, name: spaceType.name, category: spaceType.category }
					: { _id: "", name: "Space" },
				location: {
					floor: floor ? { _id: floor._id, name: floor.name } : { _id: "", name: "Floor" },
					building: building
						? { _id: building._id, name: building.name }
						: { _id: "", name: "Building" },
				},
			};
		});
	}, [rawReservations, spaceMap, placeMap, spaceTypeMap]);

	return {
		transformedReservations,
		placeMap,
		places,
		spaceTypes,
	};
}
