/**
 * Shared SVG Parsing Utilities
 *
 * The pure string parsing lives in `@app/map-core`. What stays here: the two Canvas2D-specific mappings,
 * which depend on browser `CanvasTextAlign` / `CanvasTextBaseline` types.
 */

export {
	stripLabelFromSvg,
	getSvgNativeSize,
	extractLabelInfo,
	ensureSvgXmlns,
} from "@app/map-core";
export type { SvgTextAnchor, SvgDominantBaseline, LabelInfo } from "@app/map-core";

import type { SvgDominantBaseline, SvgTextAnchor } from "@app/map-core";

/**
 * Convert SVG text-anchor to Canvas textAlign
 */
export function svgTextAnchorToCanvas(anchor: SvgTextAnchor): CanvasTextAlign {
	if (anchor === "middle") return "center";
	if (anchor === "end") return "right";
	return "left";
}

/**
 * Convert SVG dominant-baseline to Canvas textBaseline
 */
export function svgBaselineToCanvas(baseline: SvgDominantBaseline): CanvasTextBaseline {
	if (baseline === "middle" || baseline === "central") return "middle";
	if (baseline === "hanging" || baseline === "text-before-edge") return "top";
	return "alphabetic";
}
