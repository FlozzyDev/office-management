import { useMemo } from "react";
import { useAdminCanvasStore } from "../../../store/admin-canvas-store";
import { buildOpenSeatThumbnailSvg } from "../../../utils/open-seat-thumbnail";
import type { FunctionContentProps } from "../FunctionPanel";

export function SpacesParkingContent({ spaceTemplates, spaceTypes }: FunctionContentProps) {
	// Derive active state from the store so external clears (ESC, canvas click,
	// deselect from another picker) instantly remove the highlight here.
	const activeTemplateId = useAdminCanvasStore((s) => s.pendingTemplate?.templateId ?? null);

	const parkingType = useMemo(
		() => spaceTypes.find((t) => t.name === "Parking Space"),
		[spaceTypes],
	);

	const parkingTemplates = useMemo(() => {
		if (!parkingType) return [];
		const templates: Array<{
			id: string;
			label: string;
			svgContent?: string;
			width: number;
			height: number;
			order: number;
		}> = [];
		for (const [id, t] of spaceTemplates) {
			if (t.space_type_id === parkingType._id) {
				templates.push({
					id,
					label: t.name,
					// Swap the placeholder portrait marker for the on-map "open
					// seat" node ("+") — same treatment as the Workspaces palette;
					// also feeds the placement ghost via pendingTemplate.
					svgContent: t.svg_data ? buildOpenSeatThumbnailSvg(t) : undefined,
					width: t.width,
					height: t.height,
					order: t.order,
				});
			}
		}
		templates.sort((a, b) => a.order - b.order);
		return templates;
	}, [spaceTemplates, parkingType]);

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

	return (
		<div className="p-4 space-y-4">
			<h3 className="text-sm font-semibold text-gray-900">Parking Spaces</h3>
			<p className="text-xs text-gray-500 leading-relaxed">
				Select a parking space template then click on the map to place.
			</p>
			<div className="border-t border-gray-100" />

			{parkingTemplates.length === 0 && (
				<p className="text-xs text-gray-400 py-2 text-center">No parking templates available</p>
			)}

			<div className="space-y-2">
				{parkingTemplates.map((t) => {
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
		</div>
	);
}
