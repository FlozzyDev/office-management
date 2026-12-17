import { PlaceHierarchyDropdown } from "@/components";
import { TabButtons } from "@/components/ui";
import type { Place } from "@/lib/api";
import { useMemo } from "react";
import type { PlaceType as StorePlaceType } from "../store";

interface StatusCounts {
	confirmed: number;
	tentative: number;
	cancelled: number;
}

interface ReservationHeaderActionsProps {
	places: Place[];
	selectedPlaceId: string | null;
	onPlaceSelect: (placeId: string, placeType: StorePlaceType, placeName: string) => void;
	statusCounts: StatusCounts;
	activeStatus: string;
	onStatusChange: (status: string) => void;
}

/**
 * Header actions for the reservations page: location dropdown + status tab counts.
 */
export function useReservationHeaderActions({
	places,
	selectedPlaceId,
	onPlaceSelect,
	statusCounts,
	activeStatus,
	onStatusChange,
}: ReservationHeaderActionsProps) {
	return useMemo(
		() => (
			<div className="flex items-center gap-3">
				<PlaceHierarchyDropdown
					id="reservation-location-select"
					places={places}
					selectedPlaceId={selectedPlaceId}
					onSelect={onPlaceSelect}
					placeholder="Select location..."
					className="w-56"
				/>
				<TabButtons<string>
					options={[
						{
							value: "confirmed",
							label: "Confirmed",
							count: statusCounts.confirmed,
						},
						{
							value: "tentative",
							label: "Tentative",
							count: statusCounts.tentative,
						},
						{
							value: "cancelled",
							label: "Cancelled",
							count: statusCounts.cancelled,
						},
					]}
					activeTab={activeStatus}
					onChange={onStatusChange}
				/>
			</div>
		),
		[places, selectedPlaceId, onPlaceSelect, statusCounts, activeStatus, onStatusChange],
	);
}
