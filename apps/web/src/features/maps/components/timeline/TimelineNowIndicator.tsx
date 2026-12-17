import { useEffect, useState } from "react";
import type { TimelineNowIndicatorProps } from "./types";
import { getCurrentTimePosition } from "./utils";

/**
 * TimelineNowIndicator - Shows the current time as a vertical red line
 *
 * Auto-updates position every minute. Only visible in live mode and
 * when "now" falls within the visible display range.
 */
export function TimelineNowIndicator({
	displayRange,
	timezone,
	visible,
}: TimelineNowIndicatorProps) {
	const [position, setPosition] = useState<number | null>(() =>
		getCurrentTimePosition(displayRange, timezone),
	);

	useEffect(() => {
		if (!visible) return;

		const updatePosition = () => {
			setPosition(getCurrentTimePosition(displayRange, timezone));
		};

		updatePosition();
		const interval = setInterval(updatePosition, 60000);
		return () => clearInterval(interval);
	}, [displayRange, timezone, visible]);

	if (!visible || position === null) {
		return null;
	}

	return (
		<div
			className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-10 pointer-events-none"
			style={{ left: `${position}%` }}
			aria-hidden="true"
		>
			<div className="absolute -top-1 left-1/2 -translate-x-1/2 w-2 h-2 rounded-full bg-red-500" />
		</div>
	);
}
