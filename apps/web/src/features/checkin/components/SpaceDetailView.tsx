import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import { useAmenities } from "@/hooks/useAmenities";
import { useSpaceTypes } from "@/hooks/useSpaceTypes";
import { useWorkingHours } from "@/hooks/useWorkingHours";
import { spacesApi, reservationsApi } from "@/lib/api";
import type { Reservation } from "@/lib/api";
import { invalidateReservationQueries } from "@/lib/query-keys";
import { useAuthStore } from "@/lib/store";
import { getWorkingHoursForDate } from "@/lib/working-days";
import { mergeBookingPolicies } from "@app/core-domain";
import type { QRCheckInSpaceInfo } from "../hooks/useQRCheckIn";
import { SpaceScheduleCard } from "./SpaceScheduleCard";
import { MobileReservationView } from "./MobileReservationView";
import {
	type TimelineSlot,
	buildTimelineSlots,
	formatMinutes,
	getOccupancyNow,
} from "../utils/schedule-utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

interface SpaceDetailViewProps {
	spaceInfo: QRCheckInSpaceInfo;
	onBack: () => void;
}

type ViewMode = "detail" | "reserve" | "success";

function getTodayDateString(): string {
	const d = new Date();
	const year = d.getFullYear();
	const month = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

function parseTimeToMinutes(time: string): number {
	const [h, m] = time.split(":").map(Number);
	return h * 60 + m;
}

/** "Reserved by X" label respecting private visibility */
function occupantLabel(slot: TimelineSlot, currentUserId?: string): string {
	const reservation = slot.reservation;
	if (slot.holders) return "fully booked";
	if (!reservation) return "reserved";
	if (reservation.organizer.user_id === currentUserId) return "reserved by you";
	if (reservation.visibility === "private" || !reservation.organizer.display_name) {
		return "reserved";
	}
	return `reserved by ${reservation.organizer.display_name}`;
}

/**
 * Current-occupancy banner: who has this space right now (or next), so a
 * scanner immediately sees whether the space is taken and by whom.
 */
function OccupancyBanner({
	reservations,
	capacity,
	workStartMin,
	workEndMin,
}: {
	reservations: Reservation[];
	capacity: number;
	workStartMin: number;
	workEndMin: number;
}) {
	const currentUser = useAuthStore((s) => s.user);
	const now = new Date();
	const nowMin = now.getHours() * 60 + now.getMinutes();

	const slots = buildTimelineSlots(
		reservations,
		workStartMin,
		workEndMin,
		capacity,
		currentUser?.id,
	);
	const { current, next } = getOccupancyNow(slots, nowMin);

	if (current) {
		const label = occupantLabel(current, currentUser?.id);
		return (
			<div className="w-full bg-red-50 border border-red-200 rounded-2xl px-4 py-3">
				<p className="text-sm font-medium text-red-700">
					Currently {label} until {formatMinutes(current.endMin)}
				</p>
				<p className="text-xs text-red-600/80 mt-0.5">
					This space can't be reserved for the current time.
				</p>
			</div>
		);
	}

	if (next) {
		const label = occupantLabel(next, currentUser?.id);
		return (
			<div className="w-full bg-orange-50 border border-orange-200 rounded-2xl px-4 py-3">
				<p className="text-sm font-medium text-orange-700">
					Available now · {label} from {formatMinutes(next.startMin)}
				</p>
			</div>
		);
	}

	return (
		<div className="w-full bg-pop-50 border border-pop-200 rounded-2xl px-4 py-3">
			<p className="text-sm font-medium text-pop-700">Available now</p>
		</div>
	);
}

/**
 * Rich space detail view shown when a user scans a QR code
 * but has no active reservation. Shows space info, amenities,
 * today's schedule, and a "Reserve Space" CTA.
 *
 * Supports inline reservation flow via state machine:
 * detail → reserve → success
 */
export function SpaceDetailView({ spaceInfo, onBack }: SpaceDetailViewProps) {
	const [viewMode, setViewMode] = useState<ViewMode>("detail");
	const queryClient = useQueryClient();
	const today = getTodayDateString();

	// Fetch full space details
	const { data: space, isLoading: spaceLoading } = useQuery({
		queryKey: ["space", spaceInfo.spaceId],
		queryFn: () => spacesApi.getById(spaceInfo.spaceId),
		staleTime: 5 * 60 * 1000,
	});

	// Fetch today's reservations for this space
	const { data: reservationsData, isLoading: reservationsLoading } = useQuery({
		queryKey: ["reservations", "by-space", spaceInfo.spaceId, today],
		queryFn: () => reservationsApi.getBySpace(spaceInfo.spaceId, today),
		staleTime: 60 * 1000,
	});

	// The floor's effective hours set the schedule bounds
	const { config: workingHours } = useWorkingHours(space?.place_id);

	// Amenities and space types from cached hooks
	const { getAmenityNames, isLoading: amenitiesLoading } = useAmenities();
	const { getSpaceType, isLoading: spaceTypesLoading } = useSpaceTypes();

	const isLoading = spaceLoading || reservationsLoading || amenitiesLoading || spaceTypesLoading;

	if (isLoading) {
		return (
			<div className="flex flex-col items-center justify-center flex-1 space-y-4">
				<Spinner size="lg" />
				<p className="text-sm text-muted-foreground">Loading space details...</p>
			</div>
		);
	}

	const amenityNames = space ? getAmenityNames(space.amenity_ids) : [];
	const spaceType = space ? getSpaceType(space.space_type_id) : undefined;
	const reservations = reservationsData?.reservations ?? [];
	const capacity = reservationsData?.slots?.total ?? 1;
	const policy = mergeBookingPolicies(reservationsData?.policy);

	// Compute working hours bounds
	let workStartMin = 480; // 8 AM default
	let workEndMin = 1080; // 6 PM default
	let workingHoursTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

	const todayHours = workingHours ? getWorkingHoursForDate(new Date(), workingHours) : null;
	if (todayHours) {
		workStartMin = parseTimeToMinutes(todayHours.start);
		workEndMin = parseTimeToMinutes(todayHours.end);
	}

	if (workingHours?.timezone) {
		workingHoursTimezone = workingHours.timezone;
	}

	const subtitle = spaceInfo.buildingName
		? `${spaceInfo.floorName} · ${spaceInfo.buildingName}`
		: spaceInfo.floorName;

	// --- Reserve view ---
	if (viewMode === "reserve") {
		return (
			<MobileReservationView
				spaceId={spaceInfo.spaceId}
				spaceName={spaceInfo.spaceName}
				reservations={reservations}
				capacity={capacity}
				policy={policy}
				workStartMin={workStartMin}
				workEndMin={workEndMin}
				workingHoursTimezone={workingHoursTimezone}
				onSuccess={() => {
					void invalidateReservationQueries(queryClient);
					setViewMode("success");
				}}
				onCancel={() => setViewMode("detail")}
			/>
		);
	}

	// --- Success view ---
	if (viewMode === "success") {
		return (
			<div className="flex flex-col items-center flex-1 space-y-4 w-full">
				<div className="w-full bg-card border border-border rounded-2xl p-6 text-center space-y-4">
					{/* Success icon */}
					<div className="w-16 h-16 mx-auto rounded-full bg-emerald-50 flex items-center justify-center">
						<svg
							className="w-8 h-8 text-emerald-500"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							strokeWidth={2}
							aria-hidden="true"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
							/>
						</svg>
					</div>

					<div className="space-y-1">
						<h2 className="text-xl font-semibold text-foreground">Reservation Confirmed</h2>
						<p className="text-sm text-muted-foreground">{spaceInfo.spaceName}</p>
						<p className="text-xs text-muted-foreground/70">{subtitle}</p>
					</div>
				</div>

				<Button size="lg" variant="primary" className="w-full" onClick={onBack}>
					Done
				</Button>
			</div>
		);
	}

	// --- Detail view (default) ---
	return (
		<div className="flex flex-col items-center flex-1 space-y-4 w-full">
			{/* Space hero card */}
			<div className="w-full bg-card border border-border rounded-2xl p-6 text-center space-y-4">
				{/* Space icon */}
				<div className="w-16 h-16 mx-auto rounded-2xl bg-pop-50 flex items-center justify-center">
					<svg
						className="w-8 h-8 text-pop-600"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						strokeWidth={1.5}
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							d="M15 10.5a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z"
						/>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							d="M19.5 10.5c0 7.142-7.5 11.25-7.5 11.25S4.5 17.642 4.5 10.5a7.5 7.5 0 1 1 15 0Z"
						/>
					</svg>
				</div>

				{/* Space details */}
				<div className="space-y-1">
					<h2 className="text-xl font-semibold text-foreground">{spaceInfo.spaceName}</h2>
					<p className="text-sm text-muted-foreground">{subtitle}</p>
					<p className="text-xs text-muted-foreground/70">
						{spaceType?.name ?? spaceInfo.spaceType}
						{space?.capacity ? ` · Up to ${space.capacity}` : ""}
					</p>
				</div>
			</div>

			{/* Current occupancy */}
			<OccupancyBanner
				reservations={reservations}
				capacity={capacity}
				workStartMin={workStartMin}
				workEndMin={workEndMin}
			/>

			{/* Amenities */}
			{amenityNames.length > 0 && (
				<div className="w-full bg-card border border-border rounded-2xl p-4">
					<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
						Amenities
					</h3>
					<div className="flex flex-wrap gap-2">
						{amenityNames.map((name) => (
							<span key={name} className="text-xs bg-pop-50 text-pop-700 px-2.5 py-1 rounded-full">
								{name}
							</span>
						))}
					</div>
				</div>
			)}

			{/* Today's schedule */}
			<SpaceScheduleCard
				reservations={reservations}
				capacity={capacity}
				workStartMin={workStartMin}
				workEndMin={workEndMin}
			/>

			{/* Actions */}
			<div className="w-full space-y-3 pt-2">
				{space?.is_reservable && (
					<Button
						size="lg"
						variant="primary"
						className="w-full"
						onClick={() => setViewMode("reserve")}
					>
						Reserve Space
					</Button>
				)}
				<Button size="md" variant="ghost" className="w-full" onClick={onBack}>
					Go Back
				</Button>
			</div>
		</div>
	);
}
