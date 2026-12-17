import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import { useMemo, useState } from "react";
import { ICON_COLOR_PRESETS } from "../../../lib/icon-colors";
import { useAdminCanvasStore } from "../../../store/admin-canvas-store";
import { applyIconTint } from "@app/map-core";
import { LabelBackgroundSwatches } from "../../admin/LabelBackgroundSwatches";
import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";
import { PaletteSection } from "./PaletteSection";

export function DesignIconsContent({ iconTemplates }: FunctionContentProps) {
	// Derive active state from the store so external clears (ESC, canvas click,
	// deselect from another picker) instantly remove the highlight here.
	const activeTemplateId = useAdminCanvasStore((s) => s.pendingTemplate?.templateId ?? null);
	// Floor-wide default tint for NEW icons — thumbnails preview it live,
	// and it's snapshotted onto each icon at placement.
	const iconDefaultColor = useAdminCanvasStore((s) => s.iconDefaultColor);
	const setIconDefaultColor = useAdminCanvasStore((s) => s.setIconDefaultColor);
	const [search, setSearch] = useState("");
	// Collapsed category folders. Default all open; searching forces matches open.
	const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

	const toggleCategory = (category: string) => {
		setCollapsed((prev) => {
			const next = new Set(prev);
			if (next.has(category)) {
				next.delete(category);
			} else {
				next.add(category);
			}
			return next;
		});
	};

	// Group by category — thumbnails carry the current default tint so what
	// you see in the palette is what lands on the map.
	const grouped = useMemo(() => {
		const groups = new Map<
			string,
			Array<{
				id: string;
				name: string;
				svgContent?: string;
				width: number;
				height: number;
				order: number;
			}>
		>();
		for (const [id, t] of iconTemplates) {
			const cat = t.category ?? "Other";
			if (!groups.has(cat)) groups.set(cat, []);
			groups.get(cat)?.push({
				id,
				name: t.name ?? "Icon",
				svgContent: t.svg_data ? applyIconTint(t.svg_data, iconDefaultColor) : undefined,
				width: t.width,
				height: t.height,
				order: t.order ?? 0,
			});
		}
		for (const rows of groups.values()) {
			rows.sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
		}
		return groups;
	}, [iconTemplates, iconDefaultColor]);

	// Filter by search
	const filteredGroups = useMemo(() => {
		if (!search) return grouped;
		const lower = search.toLowerCase();
		const result = new Map<string, typeof grouped extends Map<string, infer V> ? V : never>();
		for (const [cat, templates] of grouped) {
			const filtered = templates.filter((t) => t.name.toLowerCase().includes(lower));
			if (filtered.length > 0) result.set(cat, filtered);
		}
		return result;
	}, [grouped, search]);

	const handleClick = (templateId: string, width: number, height: number, svgData?: string) => {
		const store = useAdminCanvasStore.getState();
		if (store.pendingTemplate?.templateId === templateId) {
			store.setPendingTemplate(null);
		} else {
			// svgData is already tinted (thumbnail transform), so the
			// placement ghost matches; color is snapshotted at creation.
			store.setPendingTemplate({
				type: "icon",
				templateId,
				width,
				height,
				svgData,
				color: store.iconDefaultColor,
			});
		}
	};

	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Icons</h3>
				<FeatureHelpIcon helpId="design-icons" label="About Icons" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				Select an icon then click on the map to place.
			</p>
			<div className="border-t border-gray-100" />

			{/* Floor-wide default tint for newly placed icons */}
			<div className="space-y-1.5">
				<span className="block text-xs text-gray-500">Default Color</span>
				<LabelBackgroundSwatches
					value={iconDefaultColor}
					onChange={setIconDefaultColor}
					presets={ICON_COLOR_PRESETS}
					ariaLabel="Default icon color"
				/>
			</div>

			<input
				type="text"
				placeholder="Search icons..."
				value={search}
				onChange={(e) => setSearch(e.target.value)}
				className="w-full px-3 py-1.5 text-sm border border-gray-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
			/>

			{filteredGroups.size === 0 && (
				<p className="text-xs text-gray-400 py-2 text-center">No icons available</p>
			)}

			{Array.from(filteredGroups.entries()).map(([category, templates]) => (
				<PaletteSection
					key={category}
					title={category}
					count={templates.length}
					open={search.length > 0 || !collapsed.has(category)}
					onToggle={() => toggleCategory(category)}
				>
					<div className="grid grid-cols-4 gap-1.5">
						{templates.map((t) => {
							const isActive = activeTemplateId === t.id;
							return (
								<Tooltip key={t.id}>
									<TooltipTrigger asChild>
										<button
											type="button"
											onClick={() => handleClick(t.id, t.width, t.height, t.svgContent)}
											className={`aspect-square rounded-lg border flex items-center justify-center transition-all ${
												isActive
													? "border-pop-500 bg-pop-50"
													: "border-gray-100 hover:border-pop-300 hover:bg-pop-50/50"
											}`}
										>
											{t.svgContent ? (
												<div
													className="w-8 h-8 flex items-center justify-center [&_svg]:w-full [&_svg]:h-full [&_svg]:block"
													// biome-ignore lint/security/noDangerouslySetInnerHtml: SVG from trusted template data
													dangerouslySetInnerHTML={{ __html: t.svgContent }}
												/>
											) : (
												<span className="text-xs text-gray-400">{t.name.charAt(0)}</span>
											)}
										</button>
									</TooltipTrigger>
									<TooltipContent>
										{t.name} ({t.width}×{t.height})
									</TooltipContent>
								</Tooltip>
							);
						})}
					</div>
				</PaletteSection>
			))}
		</div>
	);
}
