interface ChevronIconProps {
	expanded?: boolean;
}

/**
 * ChevronIcon - Animated arrow indicator for expandable sections
 *
 * Rotates 90 degrees when expanded.
 */
export function ChevronIcon({ expanded = false }: ChevronIconProps) {
	return (
		<svg
			width="12"
			height="12"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			strokeWidth="2"
			strokeLinecap="round"
			strokeLinejoin="round"
			className={`transition-transform ${expanded ? "rotate-90" : ""}`}
			aria-hidden="true"
		>
			<polyline points="9 18 15 12 9 6" />
		</svg>
	);
}

interface CollapsibleGroupProps {
	/** Group title displayed in the header */
	title: string;
	/** Optional count badge displayed on the right */
	count?: number;
	/** Optional color indicator dot */
	color?: string;
	/** Whether the group is expanded */
	expanded: boolean;
	/** Called when the header is clicked to toggle expansion */
	onToggle: () => void;
	/** Content rendered when expanded */
	children: React.ReactNode;
	/** Optional warning/error badge count (displayed in red) */
	badge?: number;
	/** Optional action element rendered in the header row (e.g. an add button) */
	action?: React.ReactNode;
}

/**
 * CollapsibleGroup - Expandable/collapsible section with header
 *
 * Used in navigation panels for grouping items by type or category.
 * Supports optional count badge and color indicator.
 *
 * The action slot is rendered outside the <button> to avoid
 * nesting interactive elements (button inside button).
 */
export function CollapsibleGroup({
	title,
	count,
	color,
	expanded,
	onToggle,
	children,
	badge,
	action,
}: CollapsibleGroupProps) {
	return (
		<div className="select-none">
			<div className="w-full flex items-center gap-2 py-1.5 px-2 rounded hover:bg-muted">
				<button
					type="button"
					onClick={onToggle}
					className="flex-1 flex items-center gap-2 text-left min-w-0"
				>
					<ChevronIcon expanded={expanded} />
					{color && (
						<div className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: color }} />
					)}
					<span className="flex-1 text-sm font-medium text-foreground truncate">{title}</span>
					{badge !== undefined && badge > 0 && (
						<span className="px-1.5 py-0.5 text-xs font-medium bg-red-100 text-red-700 rounded-full">
							{badge}
						</span>
					)}
					{count !== undefined && <span className="text-xs text-muted-foreground">{count}</span>}
				</button>
				{action}
			</div>
			{expanded && <div className="ml-4 border-l border-border pl-2">{children}</div>}
		</div>
	);
}
