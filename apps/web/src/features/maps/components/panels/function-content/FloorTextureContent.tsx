import {
	FLOOR_PATTERN_CATEGORIES,
	FLOOR_PATTERNS,
	type FloorPattern,
	type FloorPatternVariant,
	floorPatternDataUri,
	floorPatternKeyOf,
	resolveFloorPatternKey,
} from "@app/map-core";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import { useState } from "react";
import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";
import { PaletteSection } from "./PaletteSection";

/**
 * Floor → Texture sub-tab.
 *
 * Vector floor material picker. Patterns are grouped into collapsible
 * category folders (Wood / Carpet / Tile / Concrete / Parking — same
 * folder affordance as the icon/object palettes); the selected pattern
 * shows a colorway swatch row beneath its card. "None" (solid fill) sits
 * above the folders. Thumbnails are the actual seamless SVG tiles as data
 * URIs — vector, so they render crisp at any size.
 */
export function FloorTextureContent({
	floorTextureKey,
	onFloorTextureChange,
}: FunctionContentProps) {
	const resolved = resolveFloorPatternKey(floorTextureKey);
	const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Floor Material</h3>
				<FeatureHelpIcon helpId="floor-material" label="About Floor Material" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				Choose a material for your workspace floor, or None for a solid fill.
			</p>
			<div className="border-t border-gray-100" />

			<div className="grid grid-cols-2 gap-2">
				<TextureTile
					label="None"
					selected={resolved === null && (floorTextureKey ?? null) === null}
					onClick={() => onFloorTextureChange?.(null)}
				>
					<div className="aspect-square bg-white flex items-center justify-center">
						<span className="text-xs text-gray-400">None</span>
					</div>
				</TextureTile>
			</div>

			{FLOOR_PATTERN_CATEGORIES.map((category) => {
				const patterns = FLOOR_PATTERNS.filter((p) => p.category === category);
				if (patterns.length === 0) return null;
				const open = !collapsed[category];
				return (
					<PaletteSection
						key={category}
						title={category}
						count={patterns.length}
						open={open}
						onToggle={() => setCollapsed((prev) => ({ ...prev, [category]: !open }))}
					>
						<div className="grid grid-cols-2 gap-2">
							{patterns.map((pattern) => {
								const isCurrent = resolved?.pattern.key === pattern.key;
								const shownVariant = isCurrent ? resolved.variant : pattern.variants[0];
								return (
									<div key={pattern.key} className={isCurrent ? "col-span-2 space-y-1.5" : ""}>
										<TextureTile
											label={pattern.name}
											selected={isCurrent}
											onClick={() =>
												onFloorTextureChange?.(floorPatternKeyOf(pattern, pattern.variants[0]))
											}
										>
											<img
												src={floorPatternDataUri({ pattern, variant: shownVariant })}
												alt={pattern.name}
												className={cn("object-cover w-full", isCurrent ? "h-20" : "aspect-square")}
											/>
											<span className="absolute bottom-0 inset-x-0 bg-black/60 text-white text-[10px] py-0.5 text-center">
												{pattern.name}
											</span>
										</TextureTile>
										{isCurrent && (
											<ColorwayRow
												pattern={pattern}
												activeVariantKey={resolved.variant.key}
												onPick={(variant) =>
													onFloorTextureChange?.(floorPatternKeyOf(pattern, variant))
												}
											/>
										)}
									</div>
								);
							})}
						</div>
					</PaletteSection>
				);
			})}
		</div>
	);
}

/**
 * Colorway swatches for the selected pattern — one dot per variant, filled
 * with the variant's representative color.
 */
function ColorwayRow({
	pattern,
	activeVariantKey,
	onPick,
}: {
	pattern: FloorPattern;
	activeVariantKey: string;
	onPick: (variant: FloorPatternVariant) => void;
}) {
	return (
		<div className="flex items-center gap-1.5 px-1">
			{pattern.variants.map((variant) => {
				const active = variant.key === activeVariantKey;
				return (
					<button
						key={variant.key}
						type="button"
						onClick={() => onPick(variant)}
						title={variant.name}
						aria-label={`${pattern.name} — ${variant.name}`}
						aria-pressed={active}
						className={cn(
							"w-6 h-6 rounded-full border transition-all duration-150",
							"hover:scale-110 active:scale-95",
							active
								? "border-pop-500 ring-2 ring-pop-500/30"
								: "border-gray-200 hover:border-pop-300",
						)}
						style={{ backgroundColor: variant.swatch }}
					/>
				);
			})}
		</div>
	);
}

/**
 * Single material tile. Wraps the swatch (image or "None" placeholder) and
 * applies hover + selected styling — kept as a sibling component so the
 * picker grid stays declarative.
 */
function TextureTile({
	children,
	selected,
	label,
	onClick,
}: {
	children: React.ReactNode;
	selected: boolean;
	label: string;
	onClick: () => void;
}) {
	return (
		<button
			type="button"
			onClick={onClick}
			aria-label={`Select ${label} floor material`}
			aria-pressed={selected}
			className={cn(
				"relative w-full rounded-xl border-2 overflow-hidden transition-all duration-150",
				"hover:scale-[1.03] hover:shadow-md hover:shadow-pop-500/15",
				"active:scale-95",
				selected
					? "border-pop-500 ring-2 ring-pop-500/30 shadow-md shadow-pop-500/20"
					: "border-gray-100 hover:border-pop-300",
			)}
		>
			{children}
			{selected && (
				<span
					aria-hidden="true"
					className="absolute top-1 right-1 w-5 h-5 rounded-full bg-pop-500 text-white flex items-center justify-center shadow-sm"
				>
					<Check className="w-3 h-3" strokeWidth={3} />
				</span>
			)}
		</button>
	);
}
