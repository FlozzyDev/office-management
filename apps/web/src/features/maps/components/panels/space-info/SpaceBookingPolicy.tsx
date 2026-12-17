import type { BookingPolicyFields } from "@/lib/api";
import { cn } from "@/lib/utils";
import {
	BadgeCheck,
	Calendar,
	ChevronDown,
	ChevronUp,
	Clock,
	Hourglass,
	TimerReset,
} from "lucide-react";
import { useState } from "react";

interface PolicyRow {
	icon: typeof Clock;
	text: string;
	important?: boolean;
}

export function SpaceBookingPolicy({
	policy,
	spaceTypeName,
}: {
	policy: Required<BookingPolicyFields>;
	spaceTypeName?: string;
}) {
	const [expanded, setExpanded] = useState(false);
	const rows: PolicyRow[] = [];

	// Check-in required is the most important rule for the user — pinned to
	// the top of the list and rendered in orange so it can't be missed.
	if (policy.check_in_required) {
		rows.push({ icon: BadgeCheck, text: "Check-in required", important: true });
		// Auto-release rides right under check-in: no-shows lose the space.
		if (policy.auto_release_enabled) {
			rows.push({
				icon: TimerReset,
				text: `Auto-released ${formatMinutes(policy.auto_release_minutes)} after start if nobody checks in`,
				important: true,
			});
		}
	}

	// Booking mode (always present)
	const modeText =
		policy.allowed_booking_modes === "all_day_only"
			? "All-day bookings only"
			: policy.allowed_booking_modes === "timed_only"
				? "Hourly bookings"
				: "Hourly or all-day bookings";
	rows.push({ icon: Clock, text: modeText });

	// Booking window
	if (policy.booking_window_enabled) {
		const windowText =
			policy.booking_window_days === 0
				? "Same day only"
				: `Up to ${policy.booking_window_days} ${policy.booking_window_days === 1 ? "day" : "days"} in advance`;
		rows.push({ icon: Calendar, text: windowText });
	}

	// Duration constraints (only meaningful for timed bookings)
	if (policy.allowed_booking_modes !== "all_day_only") {
		const min = policy.min_duration_minutes;
		const max = policy.max_duration_minutes;
		if (min && max) {
			rows.push({
				icon: Hourglass,
				text: `${formatMinutes(min)} – ${formatMinutes(max)} duration`,
			});
		} else if (min) {
			rows.push({ icon: Hourglass, text: `Min ${formatMinutes(min)} per booking` });
		} else if (max) {
			rows.push({ icon: Hourglass, text: `Max ${formatMinutes(max)} per booking` });
		}
	}

	// Per-user daily caps are NOT policy — they live on User.booking_allowances
	// and surface through booking errors, not this panel.

	if (rows.length === 0) return null;

	// Important rows (check-in + auto-release) are pushed first and always
	// stay visible — collapsing must never hide "no-shows lose this space".
	const collapsedCount = Math.max(1, rows.filter((r) => r.important).length);
	const visibleRows = expanded ? rows : rows.slice(0, collapsedCount);
	const hiddenCount = rows.length - collapsedCount;

	return (
		<div className="border-t border-gray-100 pt-4">
			<h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
				Booking Policy
				{spaceTypeName && <span className="text-gray-400"> — {spaceTypeName}</span>}
			</h4>
			<div className="space-y-2">
				{visibleRows.map(({ icon: Icon, text, important }) => (
					<div
						key={text}
						className={cn(
							"flex items-center gap-2 text-sm",
							important ? "text-orange-700 font-medium" : "text-gray-800",
						)}
					>
						<Icon
							className={cn(
								"w-4 h-4 flex-shrink-0",
								important ? "text-orange-600" : "text-gray-400",
							)}
							aria-hidden="true"
						/>
						<span>{text}</span>
					</div>
				))}
			</div>
			{hiddenCount > 0 && (
				<button
					type="button"
					onClick={() => setExpanded((v) => !v)}
					className="mt-3 flex items-center gap-1 text-xs font-medium text-gray-500 hover:text-gray-700 transition-colors"
				>
					{expanded ? (
						<>
							<ChevronUp className="w-3 h-3" aria-hidden="true" />
							Show less
						</>
					) : (
						<>
							<ChevronDown className="w-3 h-3" aria-hidden="true" />
							Show {hiddenCount} more
						</>
					)}
				</button>
			)}
		</div>
	);
}

function formatMinutes(minutes: number): string {
	if (minutes % 60 === 0) return `${minutes / 60}h`;
	if (minutes < 60) return `${minutes}m`;
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	return `${h}h ${m}m`;
}
