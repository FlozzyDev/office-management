import { useAuthStore } from "@/lib/store";
import type { Reservation } from "@/lib/api";
import { useMemo } from "react";
import {
	type TimelineSlot,
	buildTimelineSlots,
	formatMinutes,
	formatDuration,
	slotTitle,
} from "../utils/schedule-utils";

interface SpaceScheduleCardProps {
	reservations: Reservation[];
	/** Bookings the space takes at one time */
	capacity?: number;
	/** Working hours start in minutes from midnight (default: 480 = 8am) */
	workStartMin?: number;
	/** Working hours end in minutes from midnight (default: 1080 = 6pm) */
	workEndMin?: number;
}

/**
 * Google Calendar mobile-style vertical schedule for a space's day.
 * Shows reservation blocks, available gaps, and a "Now" indicator.
 */
export function SpaceScheduleCard({
	reservations,
	capacity = 1,
	workStartMin = 480,
	workEndMin = 1080,
}: SpaceScheduleCardProps) {
	const currentUser = useAuthStore((s) => s.user);

	const now = new Date();
	const nowMin = now.getHours() * 60 + now.getMinutes();
	const isWithinWorkingHours = nowMin >= workStartMin && nowMin <= workEndMin;

	const slots = useMemo(
		() => buildTimelineSlots(reservations, workStartMin, workEndMin, capacity, currentUser?.id),
		[reservations, workStartMin, workEndMin, capacity, currentUser?.id],
	);

	const formattedDate = now.toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
	});

	const hasReservations = reservations.some((r) => r.status !== "cancelled");

	return (
		<div className="w-full bg-card border border-border rounded-2xl p-6 space-y-4">
			{/* Header */}
			<div className="flex items-center justify-between">
				<h3 className="text-sm font-semibold text-foreground">Today's Schedule</h3>
				<span className="text-xs text-muted-foreground">{formattedDate}</span>
			</div>

			{/* Empty state */}
			{!hasReservations ? (
				<div className="flex flex-col items-center py-6 space-y-2">
					<div className="w-10 h-10 rounded-full bg-emerald-50 flex items-center justify-center">
						<svg
							className="w-5 h-5 text-emerald-500"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							strokeWidth={1.5}
							aria-hidden="true"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								d="M9 12.75 11.25 15 15 9.75M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
							/>
						</svg>
					</div>
					<p className="text-sm text-muted-foreground text-center">
						No reservations today — this space is available all day
					</p>
				</div>
			) : (
				<div className="space-y-1.5">
					{slots.map((slot, idx) => {
						// Insert "Now" indicator before the first slot that starts after now
						const prevSlot = idx > 0 ? slots[idx - 1] : null;
						const showNowBefore =
							isWithinWorkingHours &&
							nowMin >= (prevSlot ? prevSlot.endMin : workStartMin) &&
							nowMin <= slot.startMin;

						return (
							<div key={`${slot.type}-${slot.startMin}`}>
								{showNowBefore && <NowIndicator />}
								{slot.type === "reservation" && slot.reservation ? (
									<ReservationSlot
										slot={slot}
										isCurrentUser={slot.reservation.organizer.user_id === currentUser?.id}
									/>
								) : (
									<AvailableSlot slot={slot} />
								)}
							</div>
						);
					})}
					{/* Show "Now" after last slot if we're past all slots */}
					{isWithinWorkingHours && slots.length > 0 && nowMin >= slots[slots.length - 1].endMin && (
						<NowIndicator />
					)}
				</div>
			)}
		</div>
	);
}

function NowIndicator() {
	return (
		<div className="flex items-center gap-2 py-1">
			<div className="w-2 h-2 rounded-full bg-red-500 shrink-0" />
			<div className="h-px flex-1 bg-red-500" />
			<span className="text-[10px] font-medium text-red-500 shrink-0">NOW</span>
		</div>
	);
}

function ReservationSlot({
	slot,
	isCurrentUser,
}: {
	slot: TimelineSlot;
	isCurrentUser: boolean;
}) {
	const r = slot.reservation;
	if (!r) return null;

	// Show who holds the block (private reservations keep the name hidden)
	const occupantName =
		!isCurrentUser && !slot.holders && r.visibility !== "private"
			? r.organizer.display_name
			: undefined;

	return (
		<div
			className={`flex rounded-xl overflow-hidden border ${
				isCurrentUser ? "border-pop-200 bg-pop-50/50" : "border-border bg-muted/30"
			}`}
		>
			{/* Accent bar */}
			<div className={`w-1 shrink-0 ${isCurrentUser ? "bg-pop-500" : "bg-gray-300"}`} />
			<div className="flex-1 px-3 py-2.5 min-w-0">
				<div className="flex items-center gap-2">
					<p className="text-sm font-medium text-foreground truncate">{slotTitle(slot)}</p>
					{isCurrentUser && (
						<span className="shrink-0 text-[10px] font-semibold bg-pop-100 text-pop-700 px-1.5 py-0.5 rounded-full">
							You
						</span>
					)}
				</div>
				{occupantName && (
					<p className="text-xs text-muted-foreground mt-0.5">Reserved by {occupantName}</p>
				)}
				<p className="text-xs text-muted-foreground mt-0.5">
					{r.is_all_day
						? "All day"
						: `${formatMinutes(slot.startMin)} – ${formatMinutes(slot.endMin)}`}
					<span className="text-muted-foreground/50">
						{" "}
						· {formatDuration(slot.startMin, slot.endMin)}
					</span>
				</p>
			</div>
		</div>
	);
}

function AvailableSlot({ slot }: { slot: TimelineSlot }) {
	const duration = slot.endMin - slot.startMin;
	// Don't show tiny gaps (less than 15 minutes)
	if (duration < 15) return null;

	return (
		<div className="flex rounded-xl border border-dashed border-border/60 bg-transparent">
			<div className="w-1 shrink-0 bg-transparent" />
			<div className="flex-1 px-3 py-2 min-w-0">
				<p className="text-xs text-muted-foreground/70">
					{formatMinutes(slot.startMin)} – {formatMinutes(slot.endMin)}
					<span className="text-muted-foreground/40">
						{" "}
						· {formatDuration(slot.startMin, slot.endMin)} available
					</span>
				</p>
			</div>
		</div>
	);
}
