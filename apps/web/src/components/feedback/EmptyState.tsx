import { cn } from "@/lib/utils";

interface EmptyStateProps {
	/** Optional icon component rendered above the title */
	icon?: React.ComponentType<{ className?: string }>;
	/** Main heading text */
	title: string;
	/** Optional secondary description text */
	description?: string;
	/** Optional action element (e.g. a Button) rendered below the description */
	action?: React.ReactNode;
	/** When true, uses smaller padding for inline/panel empty states */
	compact?: boolean;
}

/**
 * Shared empty state component for lists, tables, panels, and full-page views.
 *
 * Renders a centered layout with optional icon, title, description, and action.
 * Use `compact` for inline contexts (side panels, cards) and default for
 * full-page or large container empty states.
 */
export function EmptyState({
	icon: Icon,
	title,
	description,
	action,
	compact = false,
}: EmptyStateProps) {
	return (
		<div
			className={cn(
				"flex flex-col items-center justify-center text-center",
				compact ? "py-8 px-4" : "py-16 px-4",
			)}
		>
			{Icon && (
				<Icon
					className={cn("text-muted-foreground/30 mb-3", compact ? "w-10 h-10" : "w-16 h-16 mb-4")}
				/>
			)}
			<h3 className={cn("font-semibold text-foreground", compact ? "text-sm" : "text-lg mb-1")}>
				{title}
			</h3>
			{description && (
				<p
					className={cn(
						"text-muted-foreground mt-1",
						compact ? "text-xs max-w-xs" : "text-sm max-w-sm",
					)}
				>
					{description}
				</p>
			)}
			{action && <div className={cn("mt-4", !compact && "mt-6")}>{action}</div>}
		</div>
	);
}
