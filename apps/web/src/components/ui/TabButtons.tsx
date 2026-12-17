interface TabOption<T extends string> {
	/** The value used to identify this tab */
	value: T;
	/** Display label for the tab */
	label: string;
	/** Optional count to display in parentheses after label */
	count?: number;
}

interface TabButtonsProps<T extends string> {
	/** Available tab options */
	options: TabOption<T>[];
	/** Currently active tab value */
	activeTab: T;
	/** Called when a tab is clicked */
	onChange: (tab: T) => void;
	/** Size variant - affects padding and font size */
	size?: "default" | "sm";
}

/**
 * TabButtons - Toggle button group for switching between views
 *
 * Generic component that works with any string union type.
 * Displays as pill-style buttons in a muted container. The active pill is
 * a single absolutely-positioned indicator that slides between tabs.
 *
 * NOTE: the indicator geometry is CSS-only arithmetic and depends on every
 * button occupying an equal-width grid track. The grid also guarantees
 * uniform tab sizes: in a shrink-wrapped container, all `1fr` tracks
 * resolve to the widest label (e.g. "Departments"), so tabs never render
 * at their individual content widths. If a variant ever drops equal
 * widths, switch to measured refs.
 *
 * @example
 * type ViewMode = "type" | "group";
 * <TabButtons<ViewMode>
 *   options={[
 *     { value: "type", label: "By Type" },
 *     { value: "group", label: "By Group" }
 *   ]}
 *   activeTab={viewMode}
 *   onChange={setViewMode}
 * />
 */
export function TabButtons<T extends string>({
	options,
	activeTab,
	onChange,
	size = "default",
}: TabButtonsProps<T>) {
	// Taller hit area than the original px-2 py-1 / px-1.5 py-0.5 — at four
	// narrow tabs in a 380px panel, the previous 20px-tall buttons were a
	// fiddle to click. Inactive tabs also get a soft hover bg so the hit
	// region is obvious before the click lands.
	const sizeClasses = size === "sm" ? "px-2 py-1 text-[10px]" : "px-2.5 py-1.5 text-xs";

	const activeIndex = options.findIndex((option) => option.value === activeTab);
	const tabCount = options.length;

	return (
		<div
			className="relative grid items-center gap-1 p-1 bg-muted rounded-lg"
			style={{ gridTemplateColumns: `repeat(${tabCount}, minmax(0, 1fr))` }}
		>
			{/* Sliding active pill. Inner width = 100% − 2×4px padding (0.5rem)
			    − (n−1)×4px gaps; translateX(i × (100% + gap)) walks the slots. */}
			{activeIndex >= 0 && tabCount > 0 && (
				<span
					aria-hidden="true"
					className="absolute inset-y-1 left-1 rounded bg-card shadow-sm transition-transform duration-200 ease-out pointer-events-none"
					style={{
						width: `calc((100% - 0.5rem - ${(tabCount - 1) * 0.25}rem) / ${tabCount})`,
						transform: `translateX(calc(${activeIndex} * (100% + 0.25rem)))`,
					}}
				/>
			)}
			{options.map((option) => (
				<button
					key={option.value}
					type="button"
					onClick={() => onChange(option.value)}
					className={`relative whitespace-nowrap ${sizeClasses} font-medium rounded transition-colors ${
						activeTab === option.value
							? "text-foreground"
							: "text-muted-foreground hover:bg-card/60 hover:text-foreground"
					} ${option.count !== undefined ? "flex flex-col items-center leading-tight" : ""}`}
				>
					<span>{option.label}</span>
					{option.count !== undefined && (
						<span className="text-[10px] opacity-70">({option.count})</span>
					)}
				</button>
			))}
		</div>
	);
}
