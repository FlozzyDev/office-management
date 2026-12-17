import type { CSSProperties } from "react";
import { useMemo } from "react";
import { cn } from "@/lib/utils";
import type { TimelineHeaderProps } from "./types";
import { generateHourLabels } from "./utils";

/**
 * TimelineHeader - Displays hour labels across the top of the timeline
 *
 * Renders only the hours within the display range (office hours plus a
 * 1-hour buffer on each side). Boundary labels (the buffer hours) are
 * muted so users can see at a glance which columns are off-hours.
 */
export function TimelineHeader({ displayRange, hourWidth }: TimelineHeaderProps) {
	const hourLabels = useMemo(() => generateHourLabels(displayRange), [displayRange]);

	// The last label is the end-of-day marker, not a column start.
	// Total width = (number of columns) * hourWidth.
	const numColumns = Math.max(0, hourLabels.length - 1);
	const totalWidth = numColumns * hourWidth;

	return (
		<div
			className="relative flex-shrink-0 border-b border-border bg-muted/50"
			style={{ width: totalWidth, height: 28 }}
		>
			{hourLabels.map((hour, index) => {
				const isFirst = index === 0;
				const isLast = index === hourLabels.length - 1;
				const isOffHours =
					hour.minutes < displayRange.openMinutes || hour.minutes > displayRange.closeMinutes;

				// First label hugs the left edge so it doesn't overhang the
				// timeline; last label hugs the right edge so the trailing
				// "M" lines up with the closed-zone block, instead of half
				// the text spilling past the timeline.
				let style: CSSProperties;
				if (isFirst) {
					style = { top: "50%", left: 8, transform: "translateY(-50%)" };
				} else if (isLast) {
					style = { top: "50%", right: 8, transform: "translateY(-50%)" };
				} else {
					style = {
						top: "50%",
						left: index * hourWidth,
						transform: "translate(-50%, -50%)",
					};
				}

				return (
					<span
						key={hour.minutes}
						className={cn(
							"absolute text-xs font-medium whitespace-nowrap",
							isOffHours ? "text-muted-foreground/50" : "text-muted-foreground",
						)}
						style={style}
					>
						{hour.label}
					</span>
				);
			})}
		</div>
	);
}
