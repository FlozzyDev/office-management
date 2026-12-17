import { Button } from "@/components";
import { SiteIcon } from "@/components/icons";
import type { ReservationCardData } from "@/components/reservations";
import { canCheckInNow } from "@/components/reservations/check-in-eligibility";
import { UserAvatar } from "@/features/users/components/shared/UserAvatar";
import { CHECK_IN_STATUS, RESERVATION_STATUS } from "@/lib/status-colors";
import { formatTime } from "@/lib/time-format";
import {
	AlertTriangle,
	ArrowLeft,
	Building2,
	Calendar,
	ChevronDown,
	ChevronUp,
	Clock,
	Layers,
	Pencil,
} from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";

/** How many attendees fit in the inline "expanded" 2-column block before
 *  we offer the dedicated full-panel attendees view (4 per column × 2). */
const ATTENDEE_INLINE_LIMIT = 8;

interface ReservationDetailContentProps {
	reservation: ReservationCardData;
	currentUserId: string;
	onCancel?: (reservation: ReservationCardData) => void;
	onCheckIn?: (reservationId: string) => void;
	onCheckOut?: (reservationId: string) => void;
	/** Called when user clicks Edit button */
	onEdit?: (reservation: ReservationCardData) => void;
	/** Whether the current user is an admin (enables admin actions) */
	isAdmin?: boolean;
	showViewOnMap?: boolean;
	/** Site timezone (IANA) for timezone-aware time display */
	timezone?: string;
}

/** Compute a human-readable "time remaining" string */
function getTimeRemaining(targetDate: Date): string | null {
	const now = new Date();
	const diffMs = targetDate.getTime() - now.getTime();
	if (diffMs <= 0) return null;
	const diffMins = Math.floor(diffMs / 60000);
	if (diffMins < 1) return "less than a minute";
	if (diffMins < 60) return `${diffMins} min`;
	const hours = Math.floor(diffMins / 60);
	const mins = diffMins % 60;
	if (mins === 0) return `${hours}h`;
	return `${hours}h ${mins}m`;
}

/**
 * Shared content for the reservation detail panel showing full reservation info and actions.
 * Used by both the Dashboard sidebar and the Map viewer detail panel.
 */
export function ReservationDetailContent({
	reservation,
	currentUserId,
	onCancel,
	onCheckIn,
	onCheckOut,
	onEdit,
	isAdmin = false,
	showViewOnMap = true,
	timezone,
}: ReservationDetailContentProps) {
	const navigate = useNavigate();

	// Attendees view machine: collapsed shows the first attendee (and a "show
	// all" toggle); expanded shows a 2-column block up to ATTENDEE_INLINE_LIMIT;
	// full takes over the entire panel content for unbounded scrolling. Reset
	// to "collapsed" when the reservation itself changes so we don't carry
	// "full" state from one reservation into the next.
	const [attendeesView, setAttendeesView] = useState<"collapsed" | "expanded" | "full">(
		"collapsed",
	);
	const attendees = reservation.attendees ?? [];
	const attendeeCount = attendees.length;

	// User data is enriched by the API — read directly from reservation
	const organizerName = reservation.organizer.display_name || reservation.organizer.email;
	const organizerEmail = reservation.organizer.email;

	const createdByName =
		reservation.created_by_user?.display_name || reservation.created_by_user?.email;
	const createdByEmail = reservation.created_by_user?.email;

	// Format date for display
	const dateDisplay = useMemo(() => {
		const dateStr = reservation.date;
		if (!dateStr) return "Date not specified";
		const [year, month, day] = dateStr.split("-").map(Number);
		const date = new Date(year, month - 1, day);
		return date.toLocaleDateString("en-US", {
			weekday: "long",
			month: "long",
			day: "numeric",
			year: "numeric",
		});
	}, [reservation.date]);

	// Format time range for display
	const timeRangeDisplay = useMemo(() => {
		if (reservation.is_all_day) return "All day";

		const startTime = reservation.start_datetime;
		const endTime = reservation.end_datetime;

		if (!startTime || !endTime) return "Time not specified";

		return `${formatTime(startTime, timezone)} - ${formatTime(endTime, timezone)}`;
	}, [reservation.is_all_day, reservation.start_datetime, reservation.end_datetime, timezone]);

	// Check if user is the organizer
	const isOrganizer = reservation.organizer?.user_id === currentUserId;

	// Check if reservation has ended
	const hasEnded = useMemo(() => {
		const now = new Date();
		if (reservation.end_datetime) {
			return now > new Date(reservation.end_datetime);
		}
		if (reservation.date) {
			return now > new Date(`${reservation.date}T23:59:59`);
		}
		return false;
	}, [reservation.end_datetime, reservation.date]);

	// Check if check-in is allowed — shared window rules (opens 1h before
	// start, closes at end); previously "any time today", which let the button
	// show hours before the server would accept the check-in.
	const canCheckIn = useMemo(() => canCheckInNow(reservation), [reservation]);

	// Check if check-out is allowed (checked in and not ended)
	const canCheckOut = useMemo(() => {
		return reservation.check_in_status === "checked_in" && !hasEnded;
	}, [reservation.check_in_status, hasEnded]);

	// Handle View on Map
	const handleViewOnMap = () => {
		navigate(
			`/maps/${reservation.location.floor._id}?date=${reservation.date}&highlight=${reservation.space._id}`,
		);
	};

	// Handle cancel
	const handleCancel = () => {
		onCancel?.(reservation);
	};

	// Status badge color
	const statusBadgeClass = useMemo(() => {
		switch (reservation.status) {
			case "confirmed":
				return RESERVATION_STATUS.confirmed.badge;
			case "tentative":
				return RESERVATION_STATUS.tentative.badge;
			case "cancelled":
				return RESERVATION_STATUS.cancelled.badge;
			default:
				return "bg-badge-neutral text-badge-neutral-foreground";
		}
	}, [reservation.status]);

	// Check-in status display
	const checkInDisplay = useMemo(() => {
		switch (reservation.check_in_status) {
			case "not_required":
				return {
					label: "Check-in Optional",
					color: CHECK_IN_STATUS.not_required.text,
				};
			case "pending":
				return {
					label: "Pending Check-in",
					color: CHECK_IN_STATUS.pending.text,
				};
			case "checked_in":
				return {
					label: "Checked In",
					color: CHECK_IN_STATUS.checked_in.text,
				};
			case "checked_out":
				return {
					label: "Checked Out",
					color: CHECK_IN_STATUS.checked_out.text,
				};
			case "auto_released":
				return {
					label: "Auto Released",
					color: CHECK_IN_STATUS.auto_released.text,
				};
			case "no_show":
				return { label: "No Show", color: CHECK_IN_STATUS.no_show.text };
			default:
				return {
					label: reservation.check_in_status,
					color: "text-muted-foreground",
				};
		}
	}, [reservation.check_in_status]);

	// Auto-release timing info for pending check-in
	const autoReleaseInfo = useMemo(() => {
		if (reservation.check_in_status !== "pending") return null;
		if (!reservation.auto_release_at) return null;

		const releaseDate = new Date(reservation.auto_release_at);
		const now = new Date();
		const isExpired = releaseDate <= now;
		const remaining = isExpired ? null : getTimeRemaining(releaseDate);
		const tz = timezone;
		const releaseTimeStr = releaseDate.toLocaleTimeString("en-US", {
			hour: "numeric",
			minute: "2-digit",
			hour12: true,
			...(tz ? { timeZone: tz } : {}),
		});

		return { releaseTimeStr, remaining, isExpired };
	}, [reservation.check_in_status, reservation.auto_release_at, timezone]);

	// Whether check-in is required (show even when status is not_required if field says otherwise)
	const checkInRequired = reservation.check_in_required === true;

	// Full attendees view — takes over the entire panel content so a long
	// guest list can scroll freely without dragging the rest of the detail
	// content along. Self-contained header with a back arrow that returns
	// to the regular reservation view.
	if (attendeesView === "full") {
		return (
			<div className="flex flex-col h-full -m-4">
				<div className="flex items-center gap-2 px-4 py-3 border-b border-border bg-card sticky top-0">
					<button
						type="button"
						onClick={() => setAttendeesView("expanded")}
						className="p-1 -ml-1 text-muted-foreground hover:text-foreground rounded-lg transition-colors"
						aria-label="Back to reservation details"
						title="Back"
					>
						<ArrowLeft className="w-4 h-4" />
					</button>
					<h3 className="text-sm font-semibold text-foreground">Attendees ({attendeeCount})</h3>
				</div>
				<div className="flex-1 overflow-y-auto px-4 py-4">
					<div className="grid grid-cols-2 gap-x-3 gap-y-2">
						{attendees.map((attendee) => (
							<AttendeeRow key={attendee.user_id || attendee.email} attendee={attendee} />
						))}
					</div>
				</div>
			</div>
		);
	}

	return (
		<div className="space-y-4">
			{/* Status Badge + Check-in Required Badge */}
			<div className="flex items-center gap-2 flex-wrap">
				<span
					className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium ${statusBadgeClass}`}
				>
					{reservation.status.charAt(0).toUpperCase() + reservation.status.slice(1)}
				</span>
				{checkInRequired &&
					reservation.check_in_status !== "checked_in" &&
					reservation.check_in_status !== "checked_out" && (
						<span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-orange-50 text-orange-700">
							<Clock className="w-3 h-3" aria-hidden="true" />
							Check-in Required
						</span>
					)}
			</div>

			{/* Space Type -> Space Name -> Title */}
			<div>
				<p className="text-xs font-medium text-muted-foreground">{reservation.spaceType.name}</p>
				<h3 className="text-lg font-semibold text-foreground mt-0.5">
					{reservation.space.label || reservation.space.name}
				</h3>
				{reservation.title && (
					<p className="text-sm text-muted-foreground mt-0.5">{reservation.title}</p>
				)}
			</div>

			{/* Time / Building / Floor - icon + text rows */}
			<div className="space-y-2">
				<div className="flex items-center gap-2 text-sm text-foreground">
					<Calendar className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
					<span>{dateDisplay}</span>
				</div>
				<div className="flex items-center gap-2 text-sm text-foreground">
					<Clock className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
					<span>{timeRangeDisplay}</span>
				</div>
				<div className="flex items-center gap-2 text-sm text-foreground">
					<Building2 className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
					<span>{reservation.location.building.name}</span>
				</div>
				<div className="flex items-center gap-2 text-sm text-foreground">
					<Layers className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
					<span>{reservation.location.floor.name}</span>
				</div>
			</div>

			{/* Divider + For Whom section */}
			<div className="border-t border-border pt-4">
				<h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
					For Whom
				</h4>

				{/* Organizer */}
				{reservation.organizer && (
					<div className="flex items-center gap-2 mb-2">
						<UserAvatar
							name={reservation.organizer.display_name}
							email={organizerEmail}
							avatar={reservation.organizer.avatar}
							size="sm"
							className="flex-shrink-0"
						/>
						<div className="min-w-0">
							<span className="text-sm text-foreground truncate block">
								{organizerName || organizerEmail}
							</span>
							{isOrganizer && (
								<span className="text-xs text-muted-foreground italic">You (Organizer)</span>
							)}
							{!isOrganizer && <span className="text-xs text-muted-foreground">Organizer</span>}
						</div>
					</div>
				)}

				{/* Created By (when different from organizer) */}
				{reservation.created_by_user &&
					reservation.created_by_user.user_id !== reservation.organizer?.user_id && (
						<div className="flex items-center gap-2 mb-2">
							<UserAvatar
								name={reservation.created_by_user?.display_name}
								email={createdByEmail}
								avatar={reservation.created_by_user?.avatar}
								size="sm"
								className="flex-shrink-0"
							/>
							<div className="min-w-0">
								<span className="text-sm text-foreground truncate block">
									{createdByName || createdByEmail}
								</span>
								<span className="text-xs text-muted-foreground">Created by</span>
							</div>
						</div>
					)}

				{/* Attendees — collapsed by default to keep the panel compact.
				    Expanded mode shows a 2-column grid capped at the inline limit;
				    once the list exceeds that limit, "View All" hands off to the
				    dedicated attendees view (rendered as an early return above). */}
				{attendeeCount > 0 && (
					<div className="mt-3">
						<p className="text-xs font-medium text-muted-foreground mb-2">
							Attendees ({attendeeCount})
						</p>
						{attendeesView === "collapsed" ? (
							<>
								<AttendeeRow attendee={attendees[0]} />
								{attendeeCount > 1 && (
									<button
										type="button"
										onClick={() => setAttendeesView("expanded")}
										className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
									>
										<ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
										Show all {attendeeCount}
									</button>
								)}
							</>
						) : (
							<>
								<div className="grid grid-cols-2 gap-x-3 gap-y-1.5">
									{attendees.slice(0, ATTENDEE_INLINE_LIMIT).map((attendee) => (
										<AttendeeRow key={attendee.user_id || attendee.email} attendee={attendee} />
									))}
								</div>
								<div className="mt-2 flex items-center gap-3">
									<button
										type="button"
										onClick={() => setAttendeesView("collapsed")}
										className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
									>
										<ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
										Show less
									</button>
									{attendeeCount > ATTENDEE_INLINE_LIMIT && (
										<button
											type="button"
											onClick={() => setAttendeesView("full")}
											className="inline-flex items-center text-xs font-medium text-pop-700 hover:text-pop-800 transition-colors"
										>
											View all {attendeeCount}
										</button>
									)}
								</div>
							</>
						)}
					</div>
				)}
			</div>

			{/* Check-in Status — "not required" is optional, not hidden */}
			{reservation.check_in_status && (
				<div className="border-t border-border pt-4">
					<h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
						Check-in Status
					</h4>
					<div className="flex items-center gap-2">
						<span className={`text-sm font-medium ${checkInDisplay.color}`}>
							{checkInDisplay.label}
						</span>
					</div>

					{/* Pending check-in: show auto-release timing */}
					{reservation.check_in_status === "pending" && autoReleaseInfo && (
						<div className="mt-2 bg-orange-50 border border-orange-200 rounded-lg px-3 py-2">
							<div className="flex items-start gap-1.5">
								<AlertTriangle
									className="w-3.5 h-3.5 text-orange-500 mt-0.5 flex-shrink-0"
									aria-hidden="true"
								/>
								<div>
									{autoReleaseInfo.isExpired ? (
										<p className="text-xs font-medium text-orange-700">
											Auto-release overdue — space may be released soon
										</p>
									) : (
										<>
											<p className="text-xs font-medium text-orange-700">
												Auto-releases at {autoReleaseInfo.releaseTimeStr}
											</p>
											{autoReleaseInfo.remaining && (
												<p className="text-xs text-orange-600 mt-0.5">
													{autoReleaseInfo.remaining} remaining to check in
												</p>
											)}
										</>
									)}
								</div>
							</div>
						</div>
					)}

					{/* Pending check-in without auto_release_at: show generic message */}
					{reservation.check_in_status === "pending" && !autoReleaseInfo && checkInRequired && (
						<p className="text-xs text-muted-foreground mt-1.5">
							Check-in is required for this reservation
						</p>
					)}
					{reservation.check_in_status === "not_required" && (
						<p className="text-xs text-muted-foreground mt-1.5">
							Check-in is optional for this reservation
						</p>
					)}

					{reservation.check_in_status === "checked_in" && reservation.checked_in_at && (
						<p className="text-xs text-muted-foreground mt-1">
							Checked in at {formatTime(reservation.checked_in_at, timezone)}
						</p>
					)}
					{reservation.check_in_status === "checked_out" && reservation.checked_out_at && (
						<p className="text-xs text-muted-foreground mt-1">
							Checked out at {formatTime(reservation.checked_out_at, timezone)}
						</p>
					)}
					{reservation.check_in_status === "auto_released" && reservation.auto_release_at && (
						<p className="text-xs text-muted-foreground mt-1">
							Auto-released at {formatTime(reservation.auto_release_at, timezone)}
						</p>
					)}
					{reservation.check_in_status === "no_show" && (
						<p className="text-xs text-muted-foreground mt-1">
							User did not check in — reservation was released
						</p>
					)}
				</div>
			)}

			{/* Actions — secondary controls (View / Edit) share a row to keep
			    the action stack compact; the primary CTA + destructive Cancel
			    each get their own full-width row for prominence. */}
			<div className="border-t border-border pt-4 space-y-1.5">
				{(() => {
					const showEdit =
						reservation.status === "confirmed" && (isOrganizer || isAdmin) && !!onEdit;
					if (!showViewOnMap && !showEdit) return null;
					return (
						<div className="flex gap-1.5">
							{showViewOnMap && (
								<Button
									variant="outline"
									size="sm"
									onClick={handleViewOnMap}
									className="flex-1 min-w-0 px-2"
								>
									<SiteIcon className="w-3.5 h-3.5 mr-1.5 flex-shrink-0" />
									<span className="truncate">View on Map</span>
								</Button>
							)}
							{showEdit && onEdit && (
								<Button
									variant="outline"
									size="sm"
									onClick={() => onEdit(reservation)}
									className="flex-1 min-w-0 px-2"
								>
									<Pencil className="w-3.5 h-3.5 mr-1.5 flex-shrink-0" aria-hidden="true" />
									<span className="truncate">Edit</span>
								</Button>
							)}
						</div>
					);
				})()}

				{canCheckIn && (isOrganizer || isAdmin) && onCheckIn && (
					<Button
						variant="primary"
						size="sm"
						onClick={() => onCheckIn(reservation._id)}
						className="w-full px-2"
					>
						<span className="truncate">Check In</span>
						<svg
							className="w-3.5 h-3.5 ml-1.5 flex-shrink-0"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="2"
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-hidden="true"
						>
							<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
							<polyline points="22 4 12 14.01 9 11.01" />
						</svg>
					</Button>
				)}

				{canCheckOut && (isOrganizer || isAdmin) && onCheckOut && (
					<Button
						variant="outline"
						size="sm"
						onClick={() => onCheckOut(reservation._id)}
						className="w-full px-2"
					>
						<span className="truncate">Check Out</span>
						<svg
							className="w-3.5 h-3.5 ml-1.5 flex-shrink-0"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							strokeWidth="2"
							strokeLinecap="round"
							strokeLinejoin="round"
							aria-hidden="true"
						>
							<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
							<polyline points="16 17 21 12 16 7" />
							<line x1="21" y1="12" x2="9" y2="12" />
						</svg>
					</Button>
				)}

				{reservation.status === "confirmed" && (isOrganizer || isAdmin) && onCancel && (
					<Button variant="destructive" size="sm" onClick={handleCancel} className="w-full px-2">
						<span className="truncate">Cancel Reservation</span>
					</Button>
				)}
			</div>
		</div>
	);
}

type Attendee = NonNullable<ReservationCardData["attendees"]>[number];

function AttendeeRow({ attendee }: { attendee: Attendee }) {
	return (
		<div className="flex items-center gap-2 min-w-0">
			<UserAvatar
				name={attendee.display_name}
				email={attendee.email}
				avatar={attendee.avatar}
				size="sm"
				className="flex-shrink-0"
			/>
			<span className="text-sm text-foreground truncate min-w-0">
				{attendee.display_name || attendee.email}
			</span>
		</div>
	);
}
