import type { CheckInStatus } from "./types";
import { CHECK_IN_STATUS } from "@/lib/status-colors";

interface CheckInIndicatorProps {
	status: CheckInStatus;
	/** Check-in timestamp (ISO string) for tooltip */
	checkedInAt?: string;
	/** Check-out timestamp (ISO string) for tooltip */
	checkedOutAt?: string;
	/** Timezone for formatting times (e.g. "America/New_York") */
	timezone?: string;
	/** Size variant */
	size?: "sm" | "lg";
}

interface StatusConfig {
	color: string;
	label: string;
	icon: "clock" | "check" | "logout" | "x";
}

const STATUS_CONFIG: Record<CheckInStatus, StatusConfig> = {
	// "Not required" = OPTIONAL: shown exactly like pending, just worded so.
	not_required: {
		icon: "clock",
		color: CHECK_IN_STATUS.not_required.text,
		label: "Check-in optional",
	},
	pending: {
		icon: "clock",
		color: CHECK_IN_STATUS.pending.text,
		label: "Check-in pending",
	},
	checked_in: {
		icon: "check",
		color: CHECK_IN_STATUS.checked_in.text,
		label: "Checked in",
	},
	checked_out: {
		icon: "logout",
		color: CHECK_IN_STATUS.checked_out.text,
		label: "Checked out",
	},
	auto_released: {
		icon: "x",
		color: CHECK_IN_STATUS.auto_released.text,
		label: "Auto-released",
	},
	no_show: { icon: "x", color: CHECK_IN_STATUS.no_show.text, label: "No-show" },
};

function ClockIcon({ className, size = 12 }: { className?: string; size?: number }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={className}
			aria-hidden="true"
		>
			<circle cx="12" cy="12" r="10" />
			<polyline points="12 6 12 12 16 14" />
		</svg>
	);
}

function CheckCircleIcon({ className, size = 12 }: { className?: string; size?: number }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={className}
			aria-hidden="true"
		>
			<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
			<polyline points="22 4 12 14.01 9 11.01" />
		</svg>
	);
}

function LogOutIcon({ className, size = 12 }: { className?: string; size?: number }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={className}
			aria-hidden="true"
		>
			<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
			<polyline points="16 17 21 12 16 7" />
			<line x1="21" y1="12" x2="9" y2="12" />
		</svg>
	);
}

function XCircleIcon({ className, size = 12 }: { className?: string; size?: number }) {
	return (
		<svg
			width={size}
			height={size}
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={className}
			aria-hidden="true"
		>
			<circle cx="12" cy="12" r="10" />
			<line x1="15" y1="9" x2="9" y2="15" />
			<line x1="9" y1="9" x2="15" y2="15" />
		</svg>
	);
}

/**
 * Format check-in time for display
 */
function formatCheckInTime(isoString: string, timezone?: string): string {
	const date = new Date(isoString);
	return date.toLocaleTimeString("en-US", {
		hour: "numeric",
		minute: "2-digit",
		hour12: true,
		...(timezone ? { timeZone: timezone } : {}),
	});
}

/**
 * Check-in status icon indicator
 */
export function CheckInIndicator({
	status,
	checkedInAt,
	checkedOutAt,
	timezone,
	size = "sm",
}: CheckInIndicatorProps) {
	const config = STATUS_CONFIG[status];

	if (!config) {
		return null;
	}

	const iconSize = size === "lg" ? 20 : 12;
	const IconComponent = {
		clock: ClockIcon,
		check: CheckCircleIcon,
		logout: LogOutIcon,
		x: XCircleIcon,
	}[config.icon];

	// Build tooltip text with check-in/check-out time if available
	let tooltipText = config.label;
	if (status === "checked_in" && checkedInAt) {
		tooltipText = `Checked in at ${formatCheckInTime(checkedInAt, timezone)}`;
	} else if (status === "checked_out" && checkedOutAt) {
		tooltipText = `Checked out at ${formatCheckInTime(checkedOutAt, timezone)}`;
	}

	return (
		<span className={`flex items-center gap-1 ${config.color}`} title={tooltipText}>
			<IconComponent size={iconSize} />
		</span>
	);
}
