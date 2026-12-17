/**
 * SpaceFactsCard — the always-present "at a glance" block.
 *
 * Every row renders regardless of data (empty values get warm copy, not
 * omission) so a bare desk still has visual weight. Icons are keyed on
 * SpaceTypeCategory — never on type-name strings.
 */

import type { Space, SpaceType, SpaceTypeCategory } from "@/lib/api";
import { spaceGroupsApi } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import {
	Armchair,
	Car,
	CalendarCheck,
	CalendarOff,
	DoorOpen,
	Layers,
	Presentation,
	Trees,
	Users,
} from "lucide-react";
import type { ComponentType, CSSProperties, ReactNode } from "react";
import { SPACE_ART_ACCENTS } from "../space-art";

const CATEGORY_ICONS: Record<SpaceTypeCategory, ComponentType<{ className?: string }>> = {
	workspace: Armchair,
	spot: Armchair,
	room: Presentation,
	office: DoorOpen,
	parking: Car,
	aoi: Trees,
};

interface SpaceFactsCardProps {
	space: Space;
	spaceType: SpaceType | undefined;
	category: SpaceTypeCategory;
}

export function SpaceFactsCard({ space, spaceType, category }: SpaceFactsCardProps) {
	const accent = SPACE_ART_ACCENTS[category];
	const TypeIcon = CATEGORY_ICONS[category];

	// Same query key/shape as the edit panel — served from cache when the
	// group was already fetched elsewhere.
	const { data: spaceGroups = [] } = useQuery({
		queryKey: ["spaceGroups", space.place_id],
		queryFn: () => spaceGroupsApi.listByPlace(space.place_id),
		enabled: !!space.groupId,
		staleTime: 60 * 1000,
	});
	const group = space.groupId ? spaceGroups.find((g) => g._id === space.groupId) : undefined;

	const capacityValue = space.capacity
		? `${space.capacity} ${space.capacity === 1 ? "person" : "people"}`
		: "—";

	const bookingValue =
		category === "aoi" ? "Browse only" : space.is_reservable ? "Reservable" : "Walk-up only";
	const BookingIcon = category !== "aoi" && space.is_reservable ? CalendarCheck : CalendarOff;

	const groupValue: ReactNode = group ? (
		<span className="inline-flex items-center gap-1.5 min-w-0">
			<span
				className="w-2 h-2 rounded-full shrink-0"
				style={{ backgroundColor: group.color ?? "#8a8680" }}
			/>
			<span className="truncate">{group.name}</span>
		</span>
	) : (
		"No group"
	);

	// AOIs are informational — capacity and groups are reservable-space
	// concepts and only confuse here. Show Type + Booking ("Browse only").
	const facts: Array<{
		label: string;
		value: ReactNode;
		icon: ComponentType<{ className?: string; style?: CSSProperties }>;
	}> =
		category === "aoi"
			? [
					{ label: "Type", value: spaceType?.name ?? "Space", icon: TypeIcon },
					{ label: "Booking", value: bookingValue, icon: BookingIcon },
				]
			: [
					{ label: "Type", value: spaceType?.name ?? "Space", icon: TypeIcon },
					{ label: "Capacity", value: capacityValue, icon: Users },
					{ label: "Booking", value: bookingValue, icon: BookingIcon },
					{ label: "Group", value: groupValue, icon: Layers },
				];

	return (
		<div className="rounded-xl bg-gray-50 border border-gray-100 p-3">
			<div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
				{facts.map(({ label, value, icon: Icon }) => (
					<div key={label} className="flex items-start gap-2 min-w-0">
						<Icon
							className="w-4 h-4 mt-0.5 shrink-0 opacity-70"
							style={{ color: accent }}
							aria-hidden="true"
						/>
						<div className="min-w-0">
							<p className="text-[11px] text-gray-500">{label}</p>
							<div className="text-sm text-gray-800 truncate">{value}</div>
						</div>
					</div>
				))}
			</div>
		</div>
	);
}
