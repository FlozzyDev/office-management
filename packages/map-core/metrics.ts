/**
 * Map metrics: every size rule of a floor in one object.
 *
 * Built once per floor from its trace and handed to the renderers and hit
 * tests, which read sizes from it. All values are map pixels.
 */

import { ZONE_LABEL_NAME_SIZE_LIMITS } from "./zone-labels";

export type WallType = "exterior" | "interior";

export type SizedKind = "desk" | "object" | "icon";

export interface Size {
	width: number;
	height: number;
}

export interface Range {
	min: number;
	max: number;
}

export type IconTier = "item" | "room" | "large";

export interface MapMetrics {
	/** Wall stroke width by wall type. */
	wallThickness: Record<WallType, number>;
	/** Door lengths: `default` is used by a door that stores no length. */
	doorLength: { default: number; small: number; medium: number; large: number };
	/** Diameter of the seat node. One size on every piece. */
	seatNodeSize: number;
	/** Diameter of the node of a multi resource, which shows its open slots. */
	multiNodeSize: number;
	/** Smallest and largest number of slots a multi resource may have. */
	slotLimits: Range;
	/** Icon sizes by tier. */
	iconTiers: { item: number; room: number; large: number };
	/** Smallest and largest wall thickness a floor may be set to. */
	wallThicknessLimits: Range;
	/** Smallest and largest door or opening length. */
	doorLengthLimits: Range;
	/** Limits on each side of a counter, cabinet or panel. */
	rectLimits: Range;
	/** Limits on a stair: box sides, radii, and the sweep of a curved one in degrees. */
	stairLimits: { side: Range; radius: Range; sweep: Range; minRun: number };
	/** Smallest and largest name size a zone label may be given. */
	zoneNameSizeLimits: Range;
	/** Resize limits per kind. Desks and objects scale against their template. */
	sizeLimits: {
		desk: { minScale: number; maxScale: number };
		object: { minScale: number; maxScale: number };
		/** Limits on an icon's long side. */
		icon: { minPx: number; maxPx: number };
	};
}

export const DEFAULT_MAP_METRICS: MapMetrics = {
	wallThickness: { exterior: 24, interior: 12 },
	doorLength: { default: 60, small: 48, medium: 60, large: 72 },
	seatNodeSize: 37,
	multiNodeSize: 48,
	slotLimits: { min: 2, max: 50 },
	iconTiers: { item: 40, room: 64, large: 96 },
	wallThicknessLimits: { min: 4, max: 64 },
	doorLengthLimits: { min: 20, max: 400 },
	rectLimits: { min: 4, max: 4000 },
	stairLimits: {
		side: { min: 28, max: 1200 },
		radius: { min: 6, max: 600 },
		sweep: { min: 30, max: 350 },
		minRun: 14,
	},
	zoneNameSizeLimits: ZONE_LABEL_NAME_SIZE_LIMITS,
	sizeLimits: {
		desk: { minScale: 0.5, maxScale: 2.5 },
		object: { minScale: 0.5, maxScale: 2.5 },
		icon: { minPx: 24, maxPx: 160 },
	},
};

/** Trace fields the metrics read. */
export interface MetricsTraceLike {
	wall_thickness?: { exterior?: number | null; interior?: number | null } | null;
}

/** The metrics of one floor: the trace's own wall thickness, else the defaults. */
export function buildMapMetrics(trace?: MetricsTraceLike | null): MapMetrics {
	const stored = trace?.wall_thickness;
	const pick = (value: number | null | undefined, fallback: number): number =>
		typeof value === "number" && value > 0 ? value : fallback;
	return {
		...DEFAULT_MAP_METRICS,
		wallThickness: {
			exterior: pick(stored?.exterior, DEFAULT_MAP_METRICS.wallThickness.exterior),
			interior: pick(stored?.interior, DEFAULT_MAP_METRICS.wallThickness.interior),
		},
	};
}

/** A whole-pixel value held inside a range. A value that is not a number becomes the fallback. */
export function clampToRange(value: number, range: Range, fallback = range.min): number {
	if (!Number.isFinite(value)) return fallback;
	return Math.round(Math.min(range.max, Math.max(range.min, value)));
}

/** Wall thickness a floor may store. */
export function clampWallThickness(metrics: MapMetrics, type: WallType, value: number): number {
	return clampToRange(value, metrics.wallThicknessLimits, metrics.wallThickness[type]);
}

/** Door or opening length a door may store. */
export function clampDoorLength(metrics: MapMetrics, value: number): number {
	return clampToRange(value, metrics.doorLengthLimits, metrics.doorLength.default);
}

/** The preset a door length equals, or null for a custom length. */
export function doorLengthPreset(
	metrics: MapMetrics,
	length: number,
): "small" | "medium" | "large" | null {
	for (const preset of ["small", "medium", "large"] as const) {
		if (metrics.doorLength[preset] === length) return preset;
	}
	return null;
}

/** Slots a multi resource may store. */
export function clampSlots(metrics: MapMetrics, value: number): number {
	return clampToRange(value, metrics.slotLimits);
}

/** Node diameter of a resource with this many slots. */
export function seatNodeSizeFor(metrics: MapMetrics, slots: number | null | undefined): number {
	return (slots ?? 1) > 1 ? metrics.multiNodeSize : metrics.seatNodeSize;
}

const ICON_TIERS: IconTier[] = ["item", "room", "large"];

/** The tier an icon of this size belongs to, or null when it matches none. */
export function iconTierForSize(metrics: MapMetrics, size: number): IconTier | null {
	return ICON_TIERS.find((tier) => metrics.iconTiers[tier] === Math.round(size)) ?? null;
}

/** Font size of the name under an icon: it grows with the icon. */
export function iconLabelFontSize(iconSize: number): number {
	return Math.max(9, Math.round(iconSize * 0.34));
}

/** The light outline behind an icon's name, by the name's font size. */
export function iconLabelHalo(fontSize: number): { color: number; alpha: number; width: number } {
	return { color: 0xfbf9f4, alpha: 0.85, width: Math.max(1.5, fontSize * 0.26) };
}

/** Gap between an icon's bottom edge and the top of its name. */
export function iconLabelGap(iconSize: number): number {
	return Math.max(3, Math.round(iconSize * 0.08));
}

/** Drawn length of a door: its own stored length, else the floor default. */
export function resolveDoorLength(
	metrics: MapMetrics,
	door: { length?: number | null } | null | undefined,
): number {
	const own = door?.length;
	return typeof own === "number" && own > 0 ? own : metrics.doorLength.default;
}

/**
 * Smallest and largest width a piece may be resized to. Height always
 * follows the template's aspect ratio.
 */
export function getWidthRange(
	metrics: MapMetrics,
	kind: SizedKind,
	template: Size,
): { min: number; max: number } {
	if (kind === "icon") {
		const longSide = Math.max(template.width, template.height);
		const { minPx, maxPx } = metrics.sizeLimits.icon;
		if (longSide <= 0) return { min: minPx, max: maxPx };
		return {
			min: Math.ceil((minPx / longSide) * template.width),
			max: Math.floor((maxPx / longSide) * template.width),
		};
	}
	const { minScale, maxScale } = metrics.sizeLimits[kind];
	return {
		min: Math.ceil(template.width * minScale),
		max: Math.floor(template.width * maxScale),
	};
}

/**
 * Clamp a requested width to the kind's limits and return the whole-pixel
 * size at the template's aspect ratio.
 */
export function clampSize(
	metrics: MapMetrics,
	kind: SizedKind,
	template: Size,
	requestedWidth: number,
): Size {
	if (template.width <= 0 || template.height <= 0) return { ...template };
	const { min, max } = getWidthRange(metrics, kind, template);
	const wanted = Number.isFinite(requestedWidth) ? requestedWidth : template.width;
	const width = Math.round(Math.min(max, Math.max(min, wanted)));
	return {
		width,
		height: Math.max(1, Math.round((width * template.height) / template.width)),
	};
}

/** The same clamp driven by a requested height. */
export function clampSizeByHeight(
	metrics: MapMetrics,
	kind: SizedKind,
	template: Size,
	requestedHeight: number,
): Size {
	if (template.width <= 0 || template.height <= 0) return { ...template };
	return clampSize(metrics, kind, template, (requestedHeight * template.width) / template.height);
}

/**
 * Width asked for by a corner-handle drag. The piece is resized about its
 * centre, so the corner follows the pointer when the half diagonal grows by
 * the distance dragged outward along it.
 */
export function widthFromCornerDrag(start: Size, outwardDelta: number): number {
	const halfDiagonal = Math.hypot(start.width, start.height) / 2;
	if (halfDiagonal <= 0) return start.width;
	return start.width * Math.max(0, (halfDiagonal + outwardDelta) / halfDiagonal);
}
