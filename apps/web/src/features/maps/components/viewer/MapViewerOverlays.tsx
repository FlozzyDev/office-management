import { useCoarsePointer } from "@/hooks/useMediaQuery";
import type { Reservation, Space, SpaceType, WorkingHoursConfig } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ChevronUp } from "lucide-react";
import { ResourceTimelinePanel, SpaceHoverTooltip } from "..";
import type { SpaceAvailabilityStatus, SpaceScheduleInfo } from "../../types";
import type { MapViewMode } from "../toolbar";

export interface MapViewerOverlaysProps {
	isEditMode: boolean;

	// Hover tooltip
	hoveredSpace: Space | null;
	hoveredSpaceAvailability: SpaceAvailabilityStatus | null;
	hoveredSpaceActiveReservation: Reservation | null;
	hoveredSpaceScheduleInfo: SpaceScheduleInfo | null;
	hoveredSpaceIsArea: boolean;
	/** Why the hovered space is restricted for this viewer ("Assigned to Sales") */
	hoveredSpaceRestrictionLabel: string | null;
	siteTimezone: string | undefined;
	mousePosition: { x: number; y: number } | null;
	hoveredSpaceId: string | null;
	selectedSpaceId: string | null;

	// Timeline panel
	timelinePanelOpen: boolean;
	selectedSpace: Space | null;
	selectedSpaceType: SpaceType | null;
	selectedSpaceReservations: Reservation[];
	selectedSpaceAvailability: SpaceAvailabilityStatus | null;
	/** Slots of the selected space still open at the time being viewed; unset for a whole-day view */
	selectedSpaceOpenSlots?: number;
	selectedDate: string;
	onTimelineDateChange: (date: string) => void;
	workingHoursConfig: WorkingHoursConfig;
	currentUserId: string | undefined;
	viewMode: MapViewMode;
	onCloseTimeline: () => void;
	/** Re-opens a closed timeline (the collapsed "Space Timeline" tab) */
	onOpenTimeline: () => void;
	onTimelineReserve: (startTime?: string) => void;
	onSelectReservation: (reservation: Reservation) => void;
	/** Effective check-in window for the selected space (resolved policy) */
	timelineCheckInWindowMinutes?: number;
	/** One-click check-in from the timeline header */
	onTimelineCheckIn?: (reservationId: string) => void;
	totalFloorReservations: number;
}

export function MapViewerOverlays(props: MapViewerOverlaysProps) {
	// Hover tooltips are pointer-hover affordances — dead weight on touch
	// (the tap-driven timeline/detail panels carry the same info there).
	const isCoarsePointer = useCoarsePointer();

	// A reservable space is selected in viewer mode — the timeline surface
	// exists (either as the full card or the collapsed re-open tab).
	const hasTimelineSpace =
		!props.isEditMode && !!props.selectedSpace && props.selectedSpace.is_reservable;

	const showTimeline = hasTimelineSpace && props.timelinePanelOpen;

	// Closed-but-available: the user dismissed the card while the space is
	// still selected. Show a small bottom-edge tab that slides it back up —
	// without this the only way back was de-selecting and re-selecting.
	const showCollapsedTab = hasTimelineSpace && !props.timelinePanelOpen;

	return (
		<>
			{/* Space Hover Tooltip */}
			{!props.isEditMode &&
				!isCoarsePointer &&
				props.hoveredSpace &&
				props.hoveredSpaceAvailability &&
				props.mousePosition &&
				props.hoveredSpaceId !== props.selectedSpaceId && (
					<SpaceHoverTooltip
						label={props.hoveredSpace.label || props.hoveredSpace.name || "Space"}
						availability={props.hoveredSpaceAvailability}
						activeReservation={props.hoveredSpaceActiveReservation}
						position={props.mousePosition}
						visible={!!props.hoveredSpaceId}
						timezone={props.siteTimezone}
						isArea={props.hoveredSpaceIsArea}
						scheduleInfo={props.hoveredSpaceScheduleInfo}
						restrictionLabel={props.hoveredSpaceRestrictionLabel}
					/>
				)}

			{/* Resource Timeline — floating card, slides up from bottom. The
			    centering frame is biased rightward so the card sits visually
			    closer to screen center on a wide display (rather than offset
			    toward the left to fully clear the right detail panel). The
			    panel is 380px wide; the smaller right inset trades a bit of
			    panel-clearance on narrow viewports for a more centered card
			    on the common case.
			    Card sizes to its content with a max-w fallback for narrow screens. */}
			<div className="fixed left-0 right-[140px] max-sm:right-0 max-sm:bottom-0 bottom-4 z-20 flex justify-center pointer-events-none">
				<div
					data-fit-inset={showTimeline ? "bottom" : undefined}
					className={cn(
						"w-fit max-w-[80vw] h-[200px] pointer-events-auto bg-white/90 backdrop-blur-md border border-gray-100 rounded-2xl shadow-lg shadow-black/5 overflow-hidden transition-transform duration-300 ease-out",
						// Mobile: full-width bottom sheet
						"max-sm:w-full max-sm:max-w-full max-sm:rounded-b-none",
						showTimeline ? "translate-y-0" : "translate-y-[224px]",
					)}
				>
					{props.selectedSpace?.is_reservable && (
						<ResourceTimelinePanel
							space={props.selectedSpace}
							spaceType={props.selectedSpaceType}
							reservations={props.selectedSpaceReservations}
							selectedDate={props.selectedDate}
							onDateChange={props.onTimelineDateChange}
							workingHoursConfig={props.workingHoursConfig}
							currentUserId={props.currentUserId}
							viewMode={props.viewMode}
							availability={props.selectedSpaceAvailability}
							openSlots={props.selectedSpaceOpenSlots}
							onClose={props.onCloseTimeline}
							onReserve={props.onTimelineReserve}
							onSelectReservation={props.onSelectReservation}
							checkInWindowMinutes={props.timelineCheckInWindowMinutes}
							onCheckIn={props.onTimelineCheckIn}
							totalFloorReservations={props.totalFloorReservations}
						/>
					)}
				</div>
			</div>

			{/* Collapsed "Space Timeline" tab — anchored to the bottom edge in
			    the same centering frame as the card. Slides down out of view
			    while the full card is up (and when no space is selected). */}
			<div className="fixed left-0 right-[140px] max-sm:right-0 bottom-0 z-20 flex justify-center pointer-events-none">
				<button
					type="button"
					onClick={props.onOpenTimeline}
					tabIndex={showCollapsedTab ? 0 : -1}
					aria-hidden={!showCollapsedTab}
					className={cn(
						// Brand green (matches CanvasToolbar / Check In) — a white tab
						// disappears against the cream map background
						"pointer-events-auto flex items-center gap-1.5 rounded-t-xl bg-pop-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-pop-500/20 cursor-pointer transition-all duration-300 ease-out hover:bg-pop-700",
						showCollapsedTab ? "translate-y-0" : "translate-y-full",
					)}
				>
					<ChevronUp className="w-4 h-4 text-white/80" aria-hidden="true" />
					Space Timeline
				</button>
			</div>
		</>
	);
}
