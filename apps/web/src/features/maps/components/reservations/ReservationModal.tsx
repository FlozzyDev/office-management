import type { WorkingHoursConfig } from "@/lib/api";
import type { BookingPolicyFields, Reservation, Space, SpaceType } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { BOOKING_POLICY_DEFAULTS } from "@app/core-domain";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AttendeeSelector, type SelectedAttendee } from "./AttendeeSelector";
import { UserSelector } from "./UserSelector";
import { MultiDayBookingTab } from "./tabs/MultiDayBookingTab";
import { SingleBookingTab } from "./tabs/SingleBookingTab";

type ActiveTab = "single" | "multi-day";

interface ReservationModalProps {
	space: Space;
	spaceType: SpaceType | null;
	/** Resolved booking policy (fully merged with defaults) */
	policy: Required<BookingPolicyFields> | null;
	selectedDate: string;
	isOpen: boolean;
	onClose: () => void;
	onSuccess: (reservation: Reservation) => void;
	/** Optional prefilled start time (HH:mm format) from timeline slot click */
	prefillStartTime?: string;
	/** Optional prefilled end time (HH:mm). When set, default duration is derived from end - start. */
	prefillEndTime?: string;
	/** Optional override for `selectedDate` (YYYY-MM-DD) when smart-prefill rolls to a different day. */
	prefillDate?: string;
	/** Optional all-day toggle prefill (e.g. all-day-only spaces). */
	prefillIsAllDay?: boolean;
	/** Site working hours for disabling non-working days */
	workingHoursConfig?: WorkingHoursConfig;
	/** First day of the week */
	weekStartDay?: "sunday" | "monday";
}

/**
 * Modal for creating a new reservation.
 * Orchestrates shared state and delegates to tab-specific booking components.
 */
export function ReservationModal({
	space,
	spaceType,
	policy,
	selectedDate,
	isOpen,
	onClose,
	onSuccess,
	prefillStartTime,
	prefillEndTime,
	prefillDate,
	prefillIsAllDay,
	workingHoursConfig,
	weekStartDay = "monday",
}: ReservationModalProps) {
	const currentUser = useAuthStore((state) => state.user);

	// Use resolved policy or fallback to defaults
	const p = policy ?? BOOKING_POLICY_DEFAULTS;

	// Determine booking mode from policy
	const bookingMode = p.allowed_booking_modes;
	const isAllDayOnly = bookingMode === "all_day_only";
	const isTimedOnly = bookingMode === "timed_only";

	// Determine if this is a meeting room
	const isMeetingRoom = spaceType?.category === "room";

	// Compute policy-aware default for isAllDay. Smart-prefill (prefillIsAllDay)
	// wins for spaces where policy is "all_day_only" or when the caller wants
	// to force the all-day tab.
	const getDefaultIsAllDay = useCallback(() => {
		if (isAllDayOnly) return true;
		if (isTimedOnly) return false;
		if (prefillIsAllDay !== undefined) return prefillIsAllDay;
		return !isMeetingRoom;
	}, [isAllDayOnly, isTimedOnly, prefillIsAllDay, isMeetingRoom]);

	// Compute default start time
	const defaultStartTime = useMemo(() => {
		if (prefillStartTime) return prefillStartTime;
		return "09:00";
	}, [prefillStartTime]);

	// Compute default duration. When the caller provided both a start and end
	// (smart-prefill flow), derive duration from end - start. Otherwise default
	// to 60 min. Always clamped to policy min/max.
	const defaultDurationMinutes = useMemo(() => {
		let preferred = 60;
		if (prefillStartTime && prefillEndTime) {
			const [sh, sm] = prefillStartTime.split(":").map(Number);
			const [eh, em] = prefillEndTime.split(":").map(Number);
			const diff = eh * 60 + em - (sh * 60 + sm);
			if (diff > 0) preferred = diff;
		}
		return Math.max(p.min_duration_minutes, Math.min(p.max_duration_minutes, preferred));
	}, [prefillStartTime, prefillEndTime, p.min_duration_minutes, p.max_duration_minutes]);

	// Effective date for the modal — smart prefill may roll to tomorrow when
	// today is exhausted (after hours / booked all day).
	const effectiveDate = prefillDate ?? selectedDate;

	// Shared form state
	const [title, setTitle] = useState("");
	const [isAllDay, setIsAllDay] = useState(getDefaultIsAllDay);
	const [activeTab, setActiveTab] = useState<ActiveTab>("single");

	// Delegate booking state
	const [isBookingForOther, setIsBookingForOther] = useState(false);
	const [organizerUserId, setOrganizerUserId] = useState<string | null>(null);

	// Attendees state (meeting rooms only)
	const [attendees, setAttendees] = useState<SelectedAttendee[]>([]);

	// Check if current user has book_for_others permission
	const canBookForOthers = useMemo(() => {
		return currentUser?.permissions?.includes("book_for_others") ?? false;
	}, [currentUser?.permissions]);

	// Sync isAllDay when booking mode changes
	useEffect(() => {
		setIsAllDay(getDefaultIsAllDay());
	}, [getDefaultIsAllDay]);

	// Determine if title field should be shown (only for Meeting Room)
	const showTitleField = isMeetingRoom;

	const spaceTypeName = spaceType?.name ?? "Space";

	const resetForm = useCallback(() => {
		setTitle("");
		setIsBookingForOther(false);
		setOrganizerUserId(null);
		setAttendees([]);
		setActiveTab("single");
	}, []);

	const handleClose = useCallback(() => {
		resetForm();
		onClose();
	}, [resetForm, onClose]);

	const handleSuccess = useCallback(
		(reservation: Reservation) => {
			onSuccess(reservation);
			resetForm();
		},
		[onSuccess, resetForm],
	);

	if (!isOpen) return null;

	const displayName = space.label || space.name || "Space";

	// Shared props passed to all tabs
	const sharedProps = {
		space,
		spaceType,
		policy: p,
		selectedDate: effectiveDate,
		isAllDay,
		isAllDayOnly,
		isTimedOnly,
		title,
		isBookingForOther,
		organizerUserId,
		attendees,
		workingHoursConfig,
		weekStartDay,
		defaultStartTime,
		defaultDurationMinutes,
		isMeetingRoom,
		spaceTypeName,
		onSuccess: handleSuccess,
		onCancel: handleClose,
	};

	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center">
			{/* Backdrop */}
			<div
				className="absolute inset-0 bg-black/50"
				onClick={handleClose}
				onKeyDown={(e) => e.key === "Escape" && handleClose()}
			/>

			{/* Modal — wide two-column for meeting rooms (attendees right), narrow for desks */}
			<div
				className={cn(
					"relative bg-card rounded-2xl shadow-xl w-full mx-4 overflow-hidden max-h-[90vh] flex flex-col",
					isMeetingRoom ? "max-w-3xl" : "max-w-md",
				)}
			>
				{/* Header */}
				<div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
					<div>
						<h2 className="text-lg font-semibold text-foreground">Reserve {displayName}</h2>
						<p className="text-sm text-muted-foreground">{spaceTypeName}</p>
					</div>
					<button
						type="button"
						onClick={handleClose}
						className="p-2 rounded-lg hover:bg-muted text-muted-foreground transition-colors"
						aria-label="Close"
					>
						<svg
							className="w-5 h-5"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							aria-hidden="true"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M6 18L18 6M6 6l12 12"
							/>
						</svg>
					</button>
				</div>

				{/* Body — columns scroll independently on sm+ so a long attendee
				    list never pushes the booking form; stacked single-scroll below sm */}
				<div className="flex flex-col sm:flex-row flex-1 min-h-0 overflow-y-auto sm:overflow-hidden">
					{/* LEFT: shared controls + active tab */}
					<div className="p-6 space-y-4 min-w-0 sm:flex-1 sm:overflow-y-auto">
						{/* Delegate Booking */}
						{canBookForOthers && (
							<div className="space-y-3">
								{!isBookingForOther ? (
									<button
										type="button"
										onClick={() => setIsBookingForOther(true)}
										className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
									>
										<svg
											className="w-4 h-4"
											fill="none"
											viewBox="0 0 24 24"
											stroke="currentColor"
											aria-hidden="true"
										>
											<path
												strokeLinecap="round"
												strokeLinejoin="round"
												strokeWidth={2}
												d="M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"
											/>
										</svg>
										Book on behalf of someone else
									</button>
								) : (
									<div>
										<div className="flex items-center justify-between mb-1.5">
											<span className="block text-sm font-medium text-foreground">Book for</span>
											<button
												type="button"
												onClick={() => {
													setIsBookingForOther(false);
													setOrganizerUserId(null);
												}}
												className="text-xs text-muted-foreground hover:text-foreground transition-colors"
											>
												Cancel
											</button>
										</div>
										<UserSelector
											value={organizerUserId}
											onChange={setOrganizerUserId}
											placeholder="Search for a user..."
											currentUserId={currentUser?.id ?? ""}
										/>
										{organizerUserId && (
											<p className="mt-1.5 text-xs text-muted-foreground">
												Space access will be checked for the selected user. Your quota will be used.
											</p>
										)}
									</div>
								)}
							</div>
						)}

						{/* Title (optional) - only for Meeting Rooms */}
						{showTitleField && (
							<div>
								<label htmlFor="title" className="block text-sm font-medium text-foreground mb-1.5">
									Title <span className="text-muted-foreground">(optional)</span>
								</label>
								<input
									id="title"
									type="text"
									value={title}
									onChange={(e) => setTitle(e.target.value)}
									placeholder="e.g., Team standup"
									className="w-full px-3 py-2 bg-muted border border-border rounded-xl text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
								/>
							</div>
						)}

						{/* Tab switcher: Single / Multi-day */}
						<div className="flex items-center gap-1 bg-muted rounded-xl p-0.5">
							<button
								type="button"
								onClick={() => setActiveTab("single")}
								className={`flex-1 px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${
									activeTab === "single"
										? "bg-card text-foreground shadow-sm"
										: "text-muted-foreground hover:text-foreground"
								}`}
							>
								Single
							</button>
							<button
								type="button"
								onClick={() => setActiveTab("multi-day")}
								className={`flex-1 px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${
									activeTab === "multi-day"
										? "bg-card text-foreground shadow-sm"
										: "text-muted-foreground hover:text-foreground"
								}`}
							>
								Multi-day
							</button>
						</div>

						{/* Booking type toggle (All Day / Timed) */}
						<div>
							<span className="block text-sm font-medium text-foreground mb-1.5">Booking Type</span>
							<div className="flex items-center bg-muted rounded-xl p-0.5">
								<button
									type="button"
									onClick={() => !isTimedOnly && setIsAllDay(true)}
									disabled={isTimedOnly}
									className={`flex-1 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
										isAllDay
											? "bg-card text-foreground shadow-sm"
											: isTimedOnly
												? "text-muted-foreground/50 cursor-not-allowed"
												: "text-muted-foreground hover:text-foreground"
									}`}
								>
									All Day
								</button>
								<button
									type="button"
									onClick={() => !isAllDayOnly && setIsAllDay(false)}
									disabled={isAllDayOnly}
									className={`flex-1 px-4 py-2 text-sm font-medium rounded-lg transition-colors ${
										!isAllDay
											? "bg-card text-foreground shadow-sm"
											: isAllDayOnly
												? "text-muted-foreground/50 cursor-not-allowed"
												: "text-muted-foreground hover:text-foreground"
									}`}
								>
									Timed
								</button>
							</div>
							{isAllDayOnly && (
								<p className="mt-2 text-xs text-muted-foreground">
									This type of space: <span className="font-medium">{spaceTypeName}</span> can only
									be booked for the entire day
								</p>
							)}
							{isTimedOnly && (
								<p className="mt-2 text-xs text-muted-foreground">
									This type of space: <span className="font-medium">{spaceTypeName}</span> requires
									timed reservations
								</p>
							)}
						</div>

						{/* Active tab content */}
						{activeTab === "single" && <SingleBookingTab {...sharedProps} />}
						{activeTab === "multi-day" && <MultiDayBookingTab {...sharedProps} />}
					</div>

					{/* RIGHT: attendees (Meeting Rooms only) */}
					{isMeetingRoom && (
						<div className="p-6 border-t border-border sm:w-80 sm:shrink-0 sm:border-t-0 sm:border-l sm:overflow-y-auto">
							<AttendeeSelector
								attendees={attendees}
								onChange={setAttendees}
								currentUserId={currentUser?.id ?? ""}
							/>
						</div>
					)}
				</div>
			</div>
		</div>
	);
}
