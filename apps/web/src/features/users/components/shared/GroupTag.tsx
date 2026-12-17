import { cn } from "@/lib/utils";
import type { UserGroup } from "@/lib/api";

interface GroupTagProps {
	group: UserGroup | string;
	onRemove?: () => void;
	size?: "sm" | "md";
	className?: string;
}

const sizeClasses = {
	sm: "px-1.5 py-0.5 text-xs gap-1",
	md: "px-2 py-0.5 text-xs gap-1.5",
};

function getGroupName(group: UserGroup | string): string {
	if (typeof group === "string") {
		return group;
	}
	return group.name;
}

const DEFAULT_GROUP_COLOR = "#7AAD85"; // sage green - matches sidebar default

function getGroupColor(group: UserGroup | string): string {
	if (typeof group === "string") {
		return DEFAULT_GROUP_COLOR;
	}
	return group.color || DEFAULT_GROUP_COLOR;
}

/**
 * Converts hex color to RGB values
 */
function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
	const result = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
	return result
		? {
				r: Number.parseInt(result[1], 16),
				g: Number.parseInt(result[2], 16),
				b: Number.parseInt(result[3], 16),
			}
		: null;
}

/**
 * Calculate relative luminance for contrast calculations
 */
function getLuminance(r: number, g: number, b: number): number {
	const [rs, gs, bs] = [r, g, b].map((c) => {
		const s = c / 255;
		return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	});
	return 0.2126 * rs + 0.7152 * gs + 0.0722 * bs;
}

/**
 * Determine if we should use dark text based on background color
 */
function shouldUseDarkText(bgColor: string): boolean {
	const rgb = hexToRgb(bgColor);
	if (!rgb) return true;
	const luminance = getLuminance(rgb.r, rgb.g, rgb.b);
	return luminance > 0.5;
}

export function GroupTag({ group, onRemove, size = "sm", className }: GroupTagProps) {
	const name = getGroupName(group);
	const color = getGroupColor(group);
	const useDarkText = shouldUseDarkText(color);

	return (
		<span
			className={cn(
				"inline-flex items-center rounded-md font-medium",
				sizeClasses[size],
				className,
			)}
			style={{
				backgroundColor: color,
				color: useDarkText ? "rgba(0,0,0,0.8)" : "rgba(255,255,255,0.95)",
			}}
		>
			{name}
			{onRemove && (
				<button
					type="button"
					onClick={(e) => {
						e.stopPropagation();
						onRemove();
					}}
					className="hover:opacity-70 transition-opacity"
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
							d="M6 18L18 6M6 6l12 12"
						/>
					</svg>
				</button>
			)}
		</span>
	);
}

interface GroupTagListProps {
	groups: (UserGroup | string)[];
	maxVisible?: number;
	onRemove?: (group: UserGroup | string) => void;
	size?: "sm" | "md";
	className?: string;
}

export function GroupTagList({
	groups,
	maxVisible = 2,
	onRemove,
	size = "sm",
	className,
}: GroupTagListProps) {
	const visibleGroups = groups.slice(0, maxVisible);
	const hiddenCount = groups.length - maxVisible;

	return (
		<div className={cn("flex flex-wrap items-center gap-1", className)}>
			{visibleGroups.map((group) => (
				<GroupTag
					key={typeof group === "string" ? group : group._id}
					group={group}
					size={size}
					onRemove={onRemove ? () => onRemove(group) : undefined}
				/>
			))}
			{hiddenCount > 0 && (
				<span className="text-xs text-muted-foreground">+{hiddenCount} more</span>
			)}
		</div>
	);
}
