import { useMemo, useState } from "react";
import { useAdminCanvasStore } from "../../../store/admin-canvas-store";
import { buildOpenSeatThumbnailSvg } from "../../../utils/open-seat-thumbnail";
import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";
import { PaletteSection } from "./PaletteSection";

interface WorkspaceTemplateRow {
	id: string;
	label: string;
	svgContent?: string;
	width: number;
	height: number;
	order: number;
}

/** Palette sections, in display order, keyed by the template's category. */
const SECTIONS: ReadonlyArray<{ category: string; title: string }> = [
	{ category: "Spot", title: "Space" },
	{ category: "Desk", title: "Desks" },
	{ category: "Cubicle", title: "Cubicles" },
];

export function SpacesWorkspacesContent({ spaceTemplates, spaceTypes }: FunctionContentProps) {
	// Derive active state from the store so external clears (ESC, canvas click,
	// deselect from another picker) instantly remove the highlight here.
	const activeTemplateId = useAdminCanvasStore((s) => s.pendingTemplate?.templateId ?? null);
	const [collapsed, setCollapsed] = useState<Set<string>>(new Set());

	// Desk and Spot are separate space TYPES (distinct policies + labels) —
	// partition the palette by type id, never by template display name.
	const deskType = useMemo(() => spaceTypes.find((t) => t.category === "workspace"), [spaceTypes]);
	const spotType = useMemo(() => spaceTypes.find((t) => t.category === "spot"), [spaceTypes]);

	// One section per library category; rows follow the library's order.
	const sections = useMemo(() => {
		const byCategory = new Map<string, WorkspaceTemplateRow[]>();
		for (const [id, t] of spaceTemplates) {
			const isDesk = deskType && t.space_type_id === deskType._id;
			const isSpot = spotType && t.space_type_id === spotType._id;
			if ((!isDesk && !isSpot) || t.deprecated) continue;
			const rows = byCategory.get(t.category) ?? [];
			rows.push({
				id,
				label: t.name,
				// The thumbnail and the placement ghost show the open-seat node.
				svgContent: t.svg_data ? buildOpenSeatThumbnailSvg(t) : undefined,
				width: t.width,
				height: t.height,
				order: t.order,
			});
			byCategory.set(t.category, rows);
		}
		return SECTIONS.map(({ category, title }) => ({
			title,
			rows: (byCategory.get(category) ?? []).sort((a, b) => a.order - b.order),
		})).filter((section) => section.rows.length > 0);
	}, [spaceTemplates, deskType, spotType]);

	const toggleSection = (title: string) => {
		setCollapsed((prev) => {
			const next = new Set(prev);
			if (next.has(title)) {
				next.delete(title);
			} else {
				next.add(title);
			}
			return next;
		});
	};

	const handleTemplateClick = (
		templateId: string,
		width: number,
		height: number,
		svgData?: string,
	) => {
		const store = useAdminCanvasStore.getState();
		if (store.pendingTemplate?.templateId === templateId) {
			store.setPendingTemplate(null);
		} else {
			store.setPendingTemplate({ type: "space", templateId, width, height, svgData });
		}
	};

	const renderRows = (rows: WorkspaceTemplateRow[]) => (
		<div className="space-y-2">
			{rows.map((t) => {
				const isActive = activeTemplateId === t.id;
				return (
					<button
						key={t.id}
						type="button"
						onClick={() => handleTemplateClick(t.id, t.width, t.height, t.svgContent)}
						className={`w-full flex items-center gap-3 px-3 py-3 rounded-xl border transition-all text-left ${
							isActive
								? "border-pop-500 bg-pop-50"
								: "border-gray-100 hover:border-pop-300 hover:bg-pop-50/50"
						}`}
					>
						<div className="w-10 h-10 rounded-lg bg-gray-100 flex items-center justify-center shrink-0 overflow-hidden">
							{t.svgContent ? (
								<div
									className="w-8 h-8 flex items-center justify-center [&_svg]:w-full [&_svg]:h-full [&_svg]:block"
									// biome-ignore lint/security/noDangerouslySetInnerHtml: SVG from trusted template data
									dangerouslySetInnerHTML={{ __html: t.svgContent }}
								/>
							) : (
								<span className="text-xs text-gray-400">{t.label.charAt(0)}</span>
							)}
						</div>
						<div>
							<p className="text-sm font-medium text-gray-900">{t.label}</p>
							<p className="text-xs text-gray-400">
								{t.width} × {t.height} px
							</p>
						</div>
					</button>
				);
			})}
		</div>
	);

	const isEmpty = sections.length === 0;

	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Workspaces</h3>
				<FeatureHelpIcon helpId="spaces-desks" label="About Workspaces" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				Select a workspace template then click on the map to place. Press R to rotate. Keep clicking
				to place multiple. A Spot is a portrait-only workspace you can drop on top of objects
				(lounge chairs, sofas) to make them reservable.
			</p>
			<div className="border-t border-gray-100" />

			{isEmpty && (
				<p className="text-xs text-gray-400 py-2 text-center">No workspace templates available</p>
			)}

			{sections.map((section) => (
				<PaletteSection
					key={section.title}
					title={section.title}
					count={section.rows.length}
					open={!collapsed.has(section.title)}
					onToggle={() => toggleSection(section.title)}
				>
					{renderRows(section.rows)}
				</PaletteSection>
			))}
		</div>
	);
}
