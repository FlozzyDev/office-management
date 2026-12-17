/**
 * ObjectVariantGrid — shared variant thumbnail grid for one object family.
 *
 * Used by ObjectEditPanel (single object — active always set) and
 * MultiSelectDetailPanel (batch apply — `activeTemplateId: null` when the
 * selection spans variants, so nothing highlights). Thumbnails render each
 * variant's SVG with the given finish via applyObjectTheme — its scoped
 * <style> injection is load-bearing with many inline SVGs on screen.
 */

import type { FloorObjectTheme, ObjectTemplate } from "@/lib/api";
import { deriveObjectVariantLabel } from "@app/core-domain";
import { applyObjectTheme } from "@app/map-core";

interface ObjectVariantGridProps {
	variants: ObjectTemplate[];
	/** Highlighted variant; null = mixed selection, no highlight. */
	activeTemplateId: string | null;
	/** Finish applied to thumbnails (grey base when finishes are mixed). */
	previewTheme: FloorObjectTheme;
	/** Family display name for the aria label. */
	familyName?: string;
	disabled?: boolean;
	onPick: (template: ObjectTemplate) => void;
}

export function ObjectVariantGrid({
	variants,
	activeTemplateId,
	previewTheme,
	familyName,
	disabled,
	onPick,
}: ObjectVariantGridProps) {
	return (
		<div className="grid grid-cols-3 gap-1.5" aria-label={`${familyName ?? "Object"} variants`}>
			{variants.map((v) => {
				const isActive = v._id === activeTemplateId;
				return (
					<button
						key={v._id}
						type="button"
						aria-pressed={isActive}
						disabled={disabled}
						onClick={() => onPick(v)}
						className={`rounded-lg border p-1.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed ${
							isActive
								? "border-pop-500 bg-pop-50 ring-2 ring-pop-500/30"
								: "border-gray-100 bg-white hover:border-pop-300 hover:bg-pop-50/50"
						}`}
					>
						<div
							className="h-10 flex items-center justify-center [&_svg]:max-w-full [&_svg]:max-h-full"
							// biome-ignore lint/security/noDangerouslySetInnerHtml: SVG from trusted template data
							dangerouslySetInnerHTML={{
								__html: applyObjectTheme(v.svg_data, previewTheme),
							}}
						/>
						<div className="mt-1 text-[10px] text-gray-600 text-center truncate">
							{v.variant ? deriveObjectVariantLabel(v.variant) : v.name}
						</div>
					</button>
				);
			})}
		</div>
	);
}
