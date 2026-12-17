import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import type { FloorObjectTheme, ObjectTemplate } from "@/lib/api";
import { type ObjectThemeId, getObjectTheme } from "@app/core-domain";
import { Plus } from "lucide-react";
import { useMemo, useState } from "react";
import { getApplicableThemes } from "../../../lib/object-theme-applicability";
import { useAdminCanvasStore } from "../../../store/admin-canvas-store";
import { applyObjectTheme } from "@app/map-core";
import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";
import { PaletteSection } from "./PaletteSection";

// Fixed display order for object category folders. Categories not in this list
// (e.g. future additions) sort after these, alphabetically among themselves.
const CATEGORY_ORDER = [
	"Seating",
	"Tables",
	"Storage",
	"Kitchen",
	"Equipment",
	"Structure",
	"Facilities",
	"Games",
	"Decor",
	"Custom",
];

function compareCategories(a: string, b: string): number {
	const ai = CATEGORY_ORDER.indexOf(a);
	const bi = CATEGORY_ORDER.indexOf(b);
	if (ai === -1 && bi === -1) return a.localeCompare(b);
	if (ai === -1) return 1;
	if (bi === -1) return -1;
	return ai - bi;
}

// The palette is read-only: object art comes from the library at deploy.
export function DesignObjectsContent({ objectTemplates }: FunctionContentProps) {
	// Derive active state from the store so external clears (ESC, canvas click,
	// deselect from another picker) instantly remove the highlight here.
	const activeTemplateId = useAdminCanvasStore((s) => s.pendingTemplate?.templateId ?? null);
	const [search, setSearch] = useState("");
	// Collapsed category folders. Default all open; searching forces matches open.
	const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
	// Per-template chosen finish (session-level, like folder collapse) — the
	// card renders in this theme and placements snapshot it.
	const [themeByTemplate, setThemeByTemplate] = useState<Map<string, ObjectThemeId>>(new Map());
	// Which card's theme slide-out is open (one at a time).
	const [openThemeMenuId, setOpenThemeMenuId] = useState<string | null>(null);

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

	// Group by category, collapsing variant FAMILIES into one card each.
	// Family key = category:type for templates WITH a variant; variant-less
	// templates (custom uploads) stay singleton cards. The card shows the
	// family's default variant (lowest `order`) plus a "×N" badge.
	const grouped = useMemo(() => {
		const families = new Map<string, ObjectTemplate[]>();
		const familyIds = new Map<string, string[]>();
		for (const [id, t] of objectTemplates) {
			const cat = t.category ?? "Other";
			const familyKey = t.variant != null ? `${cat}:${t.type}` : `solo:${id}`;
			if (!families.has(familyKey)) {
				families.set(familyKey, []);
				familyIds.set(familyKey, []);
			}
			families.get(familyKey)?.push(t);
			familyIds.get(familyKey)?.push(id);
		}

		const groups = new Map<
			string,
			Array<{
				id: string;
				name: string;
				svgData: string;
				width: number;
				height: number;
				themes: ObjectThemeId[];
				variantCount: number;
			}>
		>();
		for (const [familyKey, members] of families) {
			const ids = familyIds.get(familyKey) ?? [];
			// Default variant = lowest order
			let bestIdx = 0;
			for (let i = 1; i < members.length; i++) {
				if ((members[i].order ?? 0) < (members[bestIdx].order ?? 0)) bestIdx = i;
			}
			const rep = members[bestIdx];
			const cat = rep.category ?? "Other";
			if (!groups.has(cat)) groups.set(cat, []);
			groups.get(cat)?.push({
				id: ids[bestIdx],
				name: rep.name ?? "Object",
				svgData: rep.svg_data,
				width: rep.width,
				height: rep.height,
				themes: getApplicableThemes({ name: rep.name, category: rep.category }),
				variantCount: members.length,
			});
		}
		for (const cards of groups.values()) {
			cards.sort((a, b) => a.name.localeCompare(b.name));
		}
		return groups;
	}, [objectTemplates]);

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

	const themeFor = (templateId: string): ObjectThemeId => themeByTemplate.get(templateId) ?? "grey";

	/** Arm (or disarm) the pending template in the given finish. */
	const armTemplate = (
		t: { id: string; width: number; height: number; svgData: string },
		theme: ObjectThemeId,
		toggleOff: boolean,
	) => {
		const store = useAdminCanvasStore.getState();
		if (toggleOff && store.pendingTemplate?.templateId === t.id) {
			store.setPendingTemplate(null);
			return;
		}
		store.setPendingTemplate({
			type: "object",
			templateId: t.id,
			width: t.width,
			height: t.height,
			// Ghost art matches the chosen finish (same substitution as the map)
			svgData: applyObjectTheme(t.svgData, theme),
			theme: theme as FloorObjectTheme,
		});
	};

	const handleCardClick = (t: {
		id: string;
		width: number;
		height: number;
		svgData: string;
	}) => {
		armTemplate(t, themeFor(t.id), true);
	};

	const handleThemePick = (
		t: { id: string; width: number; height: number; svgData: string },
		theme: ObjectThemeId,
	) => {
		setThemeByTemplate((prev) => {
			const next = new Map(prev);
			next.set(t.id, theme);
			return next;
		});
		// Selecting a theme also arms the template so the next map click
		// places it in that finish.
		armTemplate(t, theme, false);
		setOpenThemeMenuId(null);
	};

	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Objects</h3>
				<FeatureHelpIcon helpId="design-objects" label="About Objects" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				Select an object then click on the map to place.
			</p>
			<div className="border-t border-gray-100" />

			<input
				type="text"
				placeholder="Search objects..."
				value={search}
				onChange={(e) => setSearch(e.target.value)}
				className="w-full px-3 py-1.5 text-sm border border-gray-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
			/>

			{filteredGroups.size === 0 && (
				<p className="text-xs text-gray-400 py-2 text-center">No objects available</p>
			)}

			{Array.from(filteredGroups.entries())
				.sort(([a], [b]) => compareCategories(a, b))
				.map(([category, templates]) => (
					<PaletteSection
						key={category}
						title={category}
						count={templates.length}
						open={search.length > 0 || !collapsed.has(category)}
						onToggle={() => toggleCategory(category)}
					>
						{/* Two columns: objects are chunkier than icons, so larger tiles
					    make them easier to identify at a glance. */}
						<div className="grid grid-cols-2 gap-1.5">
							{templates.map((t) => {
								const isActive = activeTemplateId === t.id;
								const theme = themeFor(t.id);
								const themedSvg = applyObjectTheme(t.svgData, theme);
								const hasThemes = t.themes.length > 1;
								const menuOpen = openThemeMenuId === t.id;
								return (
									<div key={t.id} className="contents">
										<div className="relative">
											<Tooltip>
												<TooltipTrigger asChild>
													<button
														type="button"
														onClick={() => handleCardClick(t)}
														className={`w-full aspect-square rounded-lg border flex items-center justify-center transition-all ${
															isActive
																? "border-pop-500 bg-pop-50"
																: "border-gray-100 hover:border-pop-300 hover:bg-pop-50/50"
														}`}
													>
														<div
															className="w-16 h-16 flex items-center justify-center [&_svg]:w-full [&_svg]:h-full [&_svg]:block"
															// biome-ignore lint/security/noDangerouslySetInnerHtml: SVG from trusted template data
															dangerouslySetInnerHTML={{ __html: themedSvg }}
														/>
													</button>
												</TooltipTrigger>
												<TooltipContent>
													{t.name} ({t.width}×{t.height})
													{theme !== "grey" ? ` · ${getObjectTheme(theme).label}` : ""}
													{t.variantCount > 1 ? ` · ${t.variantCount} variants` : ""}
												</TooltipContent>
											</Tooltip>
											{/* Variant-count badge — variants are switched from the
										    object's edit panel after placement. */}
											{t.variantCount > 1 && (
												<span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded-full text-[10px] font-medium bg-white/90 border border-gray-200 text-gray-600 pointer-events-none">
													×{t.variantCount}
												</span>
											)}
											{/* Corner "+" — opens the finish slide-out. Only for
										    templates with more than one applicable finish. */}
											{hasThemes && (
												<button
													type="button"
													aria-label={`${t.name} color themes`}
													aria-expanded={menuOpen}
													onClick={(e) => {
														e.stopPropagation();
														setOpenThemeMenuId(menuOpen ? null : t.id);
													}}
													className={`absolute top-1 right-1 w-5 h-5 rounded-full border flex items-center justify-center transition-all ${
														menuOpen
															? "bg-pop-500 border-pop-500 text-white rotate-45"
															: "bg-white/90 border-gray-200 text-gray-500 hover:border-pop-400 hover:text-pop-600"
													}`}
												>
													<Plus className="w-3 h-3" aria-hidden="true" />
												</button>
											)}
										</div>
										{/* Finish slide-out — spans the full palette width right
									    under the card's row; picking a finish restyles the card
									    AND arms the template in that finish. */}
										{menuOpen && (
											<div className="col-span-2 animate-pop rounded-xl border border-pop-200 bg-pop-50/50 p-2">
												<div className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 mb-1.5">
													{t.name} — Finish
												</div>
												<div className="flex gap-1.5">
													{t.themes.map((themeId) => {
														const opt = getObjectTheme(themeId);
														const isPicked = theme === themeId;
														return (
															<button
																key={themeId}
																type="button"
																onClick={() => handleThemePick(t, themeId)}
																className={`flex-1 rounded-lg border p-1 transition-all ${
																	isPicked
																		? "border-pop-500 bg-white ring-2 ring-pop-500/30"
																		: "border-gray-100 bg-white hover:border-pop-300"
																}`}
															>
																<div
																	className="w-full h-10 flex items-center justify-center [&_svg]:max-w-full [&_svg]:max-h-full"
																	// biome-ignore lint/security/noDangerouslySetInnerHtml: SVG from trusted template data
																	dangerouslySetInnerHTML={{
																		__html: applyObjectTheme(t.svgData, themeId),
																	}}
																/>
																<div className="mt-0.5 text-[10px] text-gray-600 text-center">
																	{opt.label}
																</div>
															</button>
														);
													})}
												</div>
											</div>
										)}
									</div>
								);
							})}
						</div>
					</PaletteSection>
				))}
		</div>
	);
}
