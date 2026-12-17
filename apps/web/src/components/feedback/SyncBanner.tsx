import { cn } from "@/lib/utils";
import { Shield } from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface SyncBannerProps {
	message: string;
	/** Optional title shown bold above the message */
	title?: string;
	/** Icon to display. Defaults to Shield for "info" variant and Info for "subtle". */
	icon?: LucideIcon;
	/** "info" = bg-blue-50 with icon + title; "subtle" = minimal text-only blue banner */
	variant?: "info" | "subtle";
	className?: string;
}

/**
 * SyncBanner - Blue informational banner for directory-synced entities.
 *
 * Usage:
 * ```tsx
 * <SyncBanner title="Directory Managed" message="Profile synced from Google Workspace" />
 * <SyncBanner variant="subtle" message="This user is managed by Google Directory." />
 * ```
 */
export function SyncBanner({ message, title, icon, variant = "info", className }: SyncBannerProps) {
	if (variant === "subtle") {
		return (
			<div className={cn("bg-blue-50 border border-blue-200 rounded-lg px-3 py-2.5", className)}>
				<p className="text-xs text-blue-700">{message}</p>
			</div>
		);
	}

	const IconComponent = icon ?? Shield;

	return (
		<div
			className={cn(
				"bg-blue-50 border border-blue-200 rounded-lg px-3 py-2 flex items-center gap-2",
				className,
			)}
		>
			<IconComponent className="w-4 h-4 text-blue-600 flex-shrink-0" />
			<div className="text-xs">
				{title && <span className="font-medium text-blue-700">{title}</span>}
				<p className="text-blue-600/80">{message}</p>
			</div>
		</div>
	);
}
