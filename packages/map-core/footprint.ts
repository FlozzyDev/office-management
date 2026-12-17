/**
 * The footprint rule: the drawn size of a placed piece, in map pixels.
 */

/** Size fields a layout position may carry. */
export interface FootprintPosition {
	width?: number | null;
	height?: number | null;
}

/** Size fields a template carries, in map pixels. */
export interface FootprintTemplate {
	width: number;
	height: number;
}

/** Box used for a placed piece whose template is not loaded. */
export const FALLBACK_FOOTPRINT: FootprintTemplate = { width: 32, height: 32 };

/**
 * The drawn size of a placed desk, object or icon in map pixels: the
 * position's own size when it has one, else the template's. Every renderer
 * and the content bounds resolve through this.
 */
export function resolveFootprint(
	pos: FootprintPosition | null | undefined,
	template: FootprintTemplate,
): { width: number; height: number } {
	return {
		width: pos?.width ?? template.width,
		height: pos?.height ?? template.height,
	};
}

/**
 * Size of the axis-aligned box around a piece rotated by `rotationDeg`
 * about its centre. Alignment guides work on this box.
 */
export function rotatedBoundsSize(
	width: number,
	height: number,
	rotationDeg: number,
): { width: number; height: number } {
	const quarter = ((rotationDeg % 360) + 360) % 360;
	if (quarter === 0 || quarter === 180) return { width, height };
	if (quarter === 90 || quarter === 270) return { width: height, height: width };
	const rad = (rotationDeg * Math.PI) / 180;
	const cos = Math.abs(Math.cos(rad));
	const sin = Math.abs(Math.sin(rad));
	return { width: width * cos + height * sin, height: width * sin + height * cos };
}
