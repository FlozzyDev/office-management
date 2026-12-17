/**
 * SpaceSlotsSection — a multi resource's slots for the time being viewed:
 * how many are open and who holds the others.
 */

import type { Reservation } from "@/lib/api";
import type { SpaceSlotUsage } from "@app/map-core";
import { formatReservationTime } from "../../timeline/utils";

interface SpaceSlotsSectionProps {
	usage: SpaceSlotUsage;
	holders: Reservation[];
	timezone?: string;
}

export function SpaceSlotsSection({ usage, holders, timezone }: SpaceSlotsSectionProps) {
	return (
		<div data-testid="space-slots">
			<div className="flex items-baseline justify-between">
				<h4 className="text-xs font-semibold uppercase tracking-wider text-gray-500">Slots</h4>
				<span
					className={
						usage.open > 0
							? "text-sm font-semibold text-emerald-700"
							: "text-sm font-semibold text-orange-700"
					}
					data-testid="space-slots-open"
				>
					{usage.open} of {usage.total} open
				</span>
			</div>
			{holders.length > 0 && (
				<ul className="mt-2 space-y-1">
					{holders.map((reservation) => (
						<li
							key={reservation._id}
							className="flex items-center justify-between gap-2 text-sm text-gray-700"
						>
							<span className="truncate">
								{reservation.organizer.display_name || reservation.organizer.email}
							</span>
							<span className="shrink-0 text-xs text-gray-500">
								{formatReservationTime(reservation, timezone)}
							</span>
						</li>
					))}
				</ul>
			)}
		</div>
	);
}
