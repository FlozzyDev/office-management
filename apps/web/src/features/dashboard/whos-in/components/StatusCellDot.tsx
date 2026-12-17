import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import type { WhosInStatus } from "@/lib/api";
import { cn } from "@/lib/utils";
import { getStatusDisplay } from "../../components/StatusDropdown";
import { formatDateLong } from "../utils";

const DOT_SIZES = {
	sm: "w-2 h-2",
	md: "w-2.5 h-2.5",
} as const;

/** Tooltip label — "N/A" reads as "Not set" in the Who's In grid */
function statusLabel(status: WhosInStatus["status"]): string {
	if (status === "na") return "Not set";
	return getStatusDisplay(status).label;
}

/**
 * One day's status as a colored dot with a date + status tooltip.
 * - `na` renders as a hollow faint dot ("Not set")
 * - `disabled` renders an invisible placeholder (keeps strips aligned)
 */
export function StatusCellDot({
	dayStatus,
	size = "md",
}: {
	dayStatus: WhosInStatus;
	size?: "sm" | "md";
}) {
	if (dayStatus.status === "disabled") {
		return <span className={cn("rounded-full", DOT_SIZES[size])} aria-hidden="true" />;
	}

	const dotClass =
		dayStatus.status === "na"
			? "border border-gray-300 bg-transparent"
			: getStatusDisplay(dayStatus.status).dotClass;

	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<span
					className={cn("inline-block rounded-full", DOT_SIZES[size], dotClass)}
					aria-label={`${formatDateLong(dayStatus.date)}: ${statusLabel(dayStatus.status)}`}
				/>
			</TooltipTrigger>
			<TooltipContent>
				{formatDateLong(dayStatus.date)} · {statusLabel(dayStatus.status)}
			</TooltipContent>
		</Tooltip>
	);
}

/** Small inline legend explaining the dot colors */
export function StatusLegend() {
	const items: Array<{ label: string; dotClass: string }> = [
		{ label: "In Office", dotClass: getStatusDisplay("in_office").dotClass },
		{ label: "Remote", dotClass: getStatusDisplay("remote").dotClass },
		{ label: "OOO", dotClass: getStatusDisplay("ooo").dotClass },
		{ label: "Not set", dotClass: "border border-gray-300 bg-transparent" },
	];

	return (
		<div className="flex items-center gap-3 text-xs text-muted-foreground">
			{items.map((item) => (
				<span key={item.label} className="inline-flex items-center gap-1.5">
					<span className={cn("w-2 h-2 rounded-full", item.dotClass)} />
					{item.label}
				</span>
			))}
		</div>
	);
}
