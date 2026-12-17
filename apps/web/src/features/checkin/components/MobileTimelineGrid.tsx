import type { Reservation } from "@/lib/api";
import {
	buildTimelineSlots,
	formatMinutes,
	formatDuration,
	slotTitle,
	snapToInterval,
	getAvailableGap,
} from "../utils/schedule-utils";
import { useEffect, useMemo, useRef, useState } from "react";

const PIXELS_PER_MINUTE = 1.5;
const HOUR_LABEL_WIDTH = 52; // px reserved for hour labels on the left

interface MobileTimelineGridProps {
	reservations: Reservation[];
	workStartMin: number;
	workEndMin: number;
	/** Bookings the space takes at one time */
	capacity?: number;
	selectedStartMin: number | null;
	selectedEndMin: number | null;
	onTapAvailable: (minute: number) => void;
	currentUserId?: string;
}

export function MobileTimelineGrid({
	reservations,
	workStartMin,
	workEndMin,
	capacity = 1,
	selectedStartMin,
	selectedEndMin,
	onTapAvailable,
	currentUserId,
}: MobileTimelineGridProps) {
	const nowRef = useRef<HTMLDivElement>(null);
	const [nowMin, setNowMin] = useState(() => {
		const now = new Date();
		return now.getHours() * 60 + now.getMinutes();
	});

	const slots = useMemo(
		() => buildTimelineSlots(reservations, workStartMin, workEndMin, capacity, currentUserId),
		[reservations, workStartMin, workEndMin, capacity, currentUserId],
	);

	const totalMinutes = workEndMin - workStartMin;
	const totalHeight = totalMinutes * PIXELS_PER_MINUTE;

	// Update now indicator every 60s
	useEffect(() => {
		const interval = setInterval(() => {
			const now = new Date();
			setNowMin(now.getHours() * 60 + now.getMinutes());
		}, 60_000);
		return () => clearInterval(interval);
	}, []);

	// Auto-scroll to now on mount
	useEffect(() => {
		if (nowRef.current) {
			nowRef.current.scrollIntoView({ block: "center", behavior: "smooth" });
		}
	}, []);

	const isNowVisible = nowMin >= workStartMin && nowMin <= workEndMin;

	// Build hour markers
	const hourMarkers: number[] = [];
	const firstHour = Math.ceil(workStartMin / 60) * 60;
	for (let min = firstHour; min <= workEndMin; min += 60) {
		hourMarkers.push(min);
	}

	function minuteToY(minute: number): number {
		return (minute - workStartMin) * PIXELS_PER_MINUTE;
	}

	function handleGapClick(
		e: React.MouseEvent<HTMLButtonElement>,
		slot: { startMin: number; endMin: number },
	) {
		const rect = e.currentTarget.getBoundingClientRect();
		const offsetY = e.clientY - rect.top;
		const slotHeight = (slot.endMin - slot.startMin) * PIXELS_PER_MINUTE;
		const ratio = offsetY / slotHeight;
		const rawMinute = slot.startMin + (slot.endMin - slot.startMin) * ratio;
		const snapped = snapToInterval(rawMinute);

		// Clamp within this gap
		const gap = getAvailableGap(slots, snapped);
		if (gap) {
			const clamped = Math.max(gap.startMin, Math.min(snapped, gap.endMin - 15));
			onTapAvailable(clamped);
		}
	}

	return (
		<div className="relative w-full" style={{ height: totalHeight }}>
			{/* Hour markers */}
			{hourMarkers.map((min) => (
				<div
					key={`hour-${min}`}
					className="absolute left-0 right-0 flex items-center"
					style={{ top: minuteToY(min) }}
				>
					<span className="text-[10px] text-muted-foreground/70 w-[52px] shrink-0 text-right pr-2 -translate-y-1/2">
						{formatMinutes(min)}
					</span>
					<div className="flex-1 h-px bg-border/50" />
				</div>
			))}

			{/* Available gap buttons (tappable) */}
			{slots
				.filter((s) => s.type === "available")
				.map((slot) => (
					<button
						type="button"
						key={`gap-${slot.startMin}`}
						className="absolute cursor-pointer hover:bg-pop-50/40 transition-colors rounded-lg"
						style={{
							top: minuteToY(slot.startMin),
							height: (slot.endMin - slot.startMin) * PIXELS_PER_MINUTE,
							left: HOUR_LABEL_WIDTH,
							right: 0,
						}}
						onClick={(e) => handleGapClick(e, slot)}
						aria-label={`Available ${formatMinutes(slot.startMin)} to ${formatMinutes(slot.endMin)}`}
					/>
				))}

			{/* Reservation blocks */}
			{slots
				.filter((s) => s.type === "reservation" && s.reservation)
				.map((slot) => {
					const r = slot.reservation;
					if (!r) return null;
					const isOwn = r.organizer.user_id === currentUserId;
					const height = (slot.endMin - slot.startMin) * PIXELS_PER_MINUTE;

					return (
						<div
							key={`res-${slot.startMin}-${r._id}`}
							className={`absolute rounded-xl border overflow-hidden ${
								isOwn ? "border-pop-200 bg-pop-50/80" : "border-border bg-muted/30"
							}`}
							style={{
								top: minuteToY(slot.startMin),
								height: Math.max(height, 24),
								left: HOUR_LABEL_WIDTH + 4,
								right: 4,
							}}
						>
							<div className="px-2.5 py-1.5 h-full flex flex-col justify-center min-w-0">
								<div className="flex items-center gap-1.5">
									<p className="text-xs font-medium text-foreground truncate">{slotTitle(slot)}</p>
									{isOwn && (
										<span className="shrink-0 text-[9px] font-semibold bg-pop-100 text-pop-700 px-1.5 py-0.5 rounded-full">
											You
										</span>
									)}
								</div>
								{height >= 40 && (
									<p className="text-[10px] text-muted-foreground mt-0.5 truncate">
										{r.is_all_day
											? "All day"
											: `${formatMinutes(slot.startMin)} – ${formatMinutes(slot.endMin)}`}
									</p>
								)}
							</div>
						</div>
					);
				})}

			{/* Selection block */}
			{selectedStartMin != null && selectedEndMin != null && (
				<div
					className="absolute rounded-xl border-2 border-dashed border-pop-400 bg-pop-100/60 pointer-events-none"
					style={{
						top: minuteToY(selectedStartMin),
						height: (selectedEndMin - selectedStartMin) * PIXELS_PER_MINUTE,
						left: HOUR_LABEL_WIDTH + 4,
						right: 4,
					}}
				>
					<div className="px-2.5 py-1.5 flex items-center gap-1.5">
						<p className="text-xs font-semibold text-pop-700">
							{formatMinutes(selectedStartMin)} – {formatMinutes(selectedEndMin)}
						</p>
						<span className="text-[10px] text-pop-600">
							({formatDuration(selectedStartMin, selectedEndMin)})
						</span>
					</div>
				</div>
			)}

			{/* Now indicator */}
			{isNowVisible && (
				<div
					ref={nowRef}
					className="absolute left-0 right-0 flex items-center z-10 pointer-events-none"
					style={{ top: minuteToY(nowMin) }}
				>
					<div className="w-[52px] flex justify-end pr-1">
						<div className="w-2.5 h-2.5 rounded-full bg-red-500 border-2 border-background" />
					</div>
					<div className="flex-1 h-0.5 bg-red-500/80" />
				</div>
			)}
		</div>
	);
}
