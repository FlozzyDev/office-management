import { useClickOutside } from "@/hooks";
import type { DailyStatusSource, DailyStatusType } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useCallback, useRef, useState } from "react";

interface StatusDropdownProps {
	/** Current status */
	status: DailyStatusType;
	/** How the status was determined */
	source: DailyStatusSource;
	/** Whether the status can be edited */
	canEdit: boolean;
	/** Callback when status is changed */
	onStatusChange: (status: DailyStatusType) => void;
	/** Callback to clear manual status (revert to auto) */
	onClearStatus?: () => void;
	/** Whether the dropdown is disabled */
	disabled?: boolean;
	/** Size variant */
	size?: "sm" | "md";
}

const STATUS_OPTIONS: Array<{
	value: DailyStatusType;
	label: string;
	color: string;
	bgClass: string;
	textClass: string;
	dotClass: string;
}> = [
	{
		value: "in_office",
		label: "In Office",
		color: "orange",
		bgClass: "bg-orange-100",
		textClass: "text-orange-700",
		dotClass: "bg-orange-500",
	},
	{
		value: "remote",
		label: "Remote",
		color: "blue",
		bgClass: "bg-blue-100",
		textClass: "text-blue-700",
		dotClass: "bg-blue-500",
	},
	{
		value: "ooo",
		label: "OOO",
		color: "gray",
		bgClass: "bg-gray-200",
		textClass: "text-gray-600",
		dotClass: "bg-gray-400",
	},
	{
		value: "na",
		label: "N/A",
		color: "gray",
		bgClass: "bg-gray-100",
		textClass: "text-gray-500",
		dotClass: "bg-gray-300",
	},
];

/**
 * Get display information for a status
 */
export function getStatusDisplay(status: DailyStatusType) {
	return STATUS_OPTIONS.find((opt) => opt.value === status) ?? STATUS_OPTIONS[3];
}

/**
 * Dropdown component for selecting daily work status
 */
export function StatusDropdown({
	status,
	source,
	onStatusChange,
	onClearStatus,
	disabled = false,
	size = "sm",
}: StatusDropdownProps) {
	const [isOpen, setIsOpen] = useState(false);
	const dropdownRef = useRef<HTMLDivElement>(null);

	// Close dropdown when clicking outside
	useClickOutside(
		dropdownRef,
		useCallback(() => setIsOpen(false), []),
	);

	const currentOption = getStatusDisplay(status);
	const isManual = source === "manual";
	const sizeClasses = size === "sm" ? "text-[10px] px-1.5 py-0.5" : "text-xs px-2 py-1";

	return (
		<div className="relative" ref={dropdownRef}>
			<button
				type="button"
				onClick={() => !disabled && setIsOpen(!isOpen)}
				disabled={disabled}
				className={cn(
					"inline-flex items-center gap-1 rounded-full font-medium transition-all",
					sizeClasses,
					currentOption.bgClass,
					currentOption.textClass,
					!disabled && "cursor-pointer hover:opacity-80",
					disabled && "opacity-50 cursor-not-allowed",
				)}
				title={
					isManual ? "Manually set status (click to change)" : `Auto: ${source} (click to override)`
				}
			>
				<span className={cn("w-1.5 h-1.5 rounded-full", currentOption.dotClass)} />
				<span>{currentOption.label}</span>
				{isManual && (
					<svg
						className="w-2.5 h-2.5 opacity-60"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth={2}
							d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
						/>
					</svg>
				)}
			</button>

			{/* Dropdown Menu */}
			{isOpen && (
				<div className="absolute z-50 mt-1 w-32 bg-card border border-border rounded-lg shadow-lg py-1 left-0">
					{STATUS_OPTIONS.map((option) => (
						<button
							key={option.value}
							type="button"
							onClick={() => {
								onStatusChange(option.value);
								setIsOpen(false);
							}}
							className={cn(
								"w-full flex items-center gap-2 px-3 py-1.5 text-xs hover:bg-muted transition-colors",
								status === option.value && "bg-muted",
							)}
						>
							<span className={cn("w-2 h-2 rounded-full", option.dotClass)} />
							<span className={option.textClass}>{option.label}</span>
						</button>
					))}

					{/* Clear option if manual */}
					{isManual && onClearStatus && (
						<>
							<div className="border-t border-border my-1" />
							<button
								type="button"
								onClick={() => {
									onClearStatus();
									setIsOpen(false);
								}}
								className="w-full flex items-center gap-2 px-3 py-1.5 text-xs text-muted-foreground hover:bg-muted transition-colors"
							>
								<svg
									className="w-3 h-3"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
									aria-hidden="true"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
									/>
								</svg>
								Reset to Auto
							</button>
						</>
					)}
				</div>
			)}
		</div>
	);
}

/**
 * Simple status indicator dot (read-only)
 */
export function StatusDot({
	status,
	size = "sm",
	showLabel = false,
}: {
	status: DailyStatusType;
	size?: "xs" | "sm" | "md";
	showLabel?: boolean;
}) {
	const option = getStatusDisplay(status);
	const sizeClasses = {
		xs: "w-1.5 h-1.5",
		sm: "w-2 h-2",
		md: "w-2.5 h-2.5",
	};

	return (
		<span className="inline-flex items-center gap-1" title={option.label}>
			<span className={cn("rounded-full", sizeClasses[size], option.dotClass)} />
			{showLabel && <span className={cn("text-[10px]", option.textClass)}>{option.label}</span>}
		</span>
	);
}
