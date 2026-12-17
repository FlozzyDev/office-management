/**
 * Zone labels and the icons that name the same thing.
 *
 * An icon inside a zone that shares a word with the zone's name (a Kitchen
 * icon in the Kitchen area) stands for that zone: the zone's label is drawn
 * under the icon and the icon's own name is not drawn, so the name appears
 * once.
 */

import { SECTION_LABEL_NAME_SIZE } from "@app/core-domain";
import type { Range } from "./metrics";
import { getPolygonHeightAtX, getPolygonWidthAtY, pointInPolygon } from "./sections/geometry";
import type { Point } from "./types";

export type ZoneLabelRole = "type" | "name" | "capacity" | "title" | "status";

export interface ZoneLabelLine {
	role: ZoneLabelRole;
	text: string;
	fontSize: number;
	/** The name is the heavy line. */
	bold: boolean;
}

export interface ZoneLabelHalo {
	color: number;
	alpha: number;
	width: number;
}

export interface ZoneLabelLayout {
	/** Lines top to bottom: type, name (one entry per line of it), booking title, capacity, status. */
	lines: ZoneLabelLine[];
	/** Space between two lines. */
	lineGap: number;
	/** Size of the whole block. */
	width: number;
	height: number;
	/** The factor every size was multiplied by. */
	scale: number;
	halo: ZoneLabelHalo;
}

export interface ZoneLabelRequest {
	name: string;
	/** The name as drawn, one entry per line (`zoneTitleLines`). Defaults to the name on one line. */
	nameLines?: string[];
	/** "Meeting Room", "Office", "Area of Interest". Not drawn under an icon. */
	typeName?: string;
	/** Leave out for a zone that is not bookable. */
	capacity?: number | null;
	/** Title of the booking in force (rooms). */
	title?: string;
	/** A status such as "Booked all day". */
	status?: string;
	/** Room the zone gives the label, across and down, as seen on screen (`extentOnScreen`). */
	width: number;
	height: number;
	/** Size of the icon the label hangs under, when one stands for the zone. */
	underIconSize?: number;
	/**
	 * Size of the name in pixels when the label has its own (`zoneLabelNameSize`).
	 * The other lines keep their proportion to it. Leave out for a label fitted to the zone.
	 */
	nameFontSize?: number;
	/** Width of `text` at `fontSize`. Defaults to an estimate by character count. */
	measure?: (text: string, fontSize: number) => number;
}

/** Sizes at scale 1. */
const BASE_FONT: Record<ZoneLabelRole, number> = {
	type: 26,
	name: SECTION_LABEL_NAME_SIZE,
	title: 24,
	capacity: 26,
	status: 22,
};
const BASE_LINE_GAP = 8;
const BASE_HALO_WIDTH = 5;
const HALO_COLOR = 0xfbf9f4;
const HALO_ALPHA = 0.7;

/** A label is never wider than this share of its zone. */
const WIDTH_SHARE = 0.8;
/** Narrowest text block a zone is sized for, so a short name is not blown up. */
const MIN_FIT_WIDTH = 250;
/** Height of zone a full three-line label needs at scale 1. */
const FULL_LABEL_ZONE_HEIGHT = 170;
const FULL_LABEL_HEIGHT = BASE_FONT.type + BASE_FONT.name + BASE_FONT.capacity + 2 * BASE_LINE_GAP;

const MAX_SCALE = 2.2;
/** Below this the small lines are unreadable and only the name is drawn. */
const MIN_FULL_SCALE = 0.34;
/** Smallest name; a zone too small for it has no label. */
const MIN_NAME_FONT = 8;
const UNDER_ICON_MAX_SCALE = 0.7;
const UNDER_LARGE_ICON_MAX_SCALE = 0.9;
const LARGE_ICON_SIZE = 96;
/** Distance from the icon's bottom edge to the middle of the first line, at scale 1. */
const UNDER_ICON_DROP = 24;

/** Smallest and largest name a label may be given. */
export const ZONE_LABEL_NAME_SIZE_LIMITS: Range = {
	min: MIN_NAME_FONT,
	max: Math.round(BASE_FONT.name * MAX_SCALE),
};

/** Most lines a zone's name is drawn on. */
export const ZONE_TITLE_MAX_LINES = 3;

/**
 * The lines of a zone title as typed: trimmed, empty ones dropped, and
 * anything past the last allowed line folded into it.
 */
export function zoneTitleLines(text: string): string[] {
	const lines = text
		.split(/\r?\n/)
		.map((line) => line.trim().replace(/\s+/g, " "))
		.filter((line) => line.length > 0);
	if (lines.length <= ZONE_TITLE_MAX_LINES) return lines;
	const head = lines.slice(0, ZONE_TITLE_MAX_LINES - 1);
	return [...head, lines.slice(ZONE_TITLE_MAX_LINES - 1).join(" ")];
}

/** A zone's one-line name: its title lines joined by a space. */
export function zoneTitleName(lines: string[]): string {
	return lines.join(" ");
}

/**
 * The lines a zone's name is drawn on. Stored lines count only while they
 * still spell the name, so a room renamed elsewhere shows its new name.
 */
export function zoneNameLines(name: string, storedLines?: string[] | null): string[] {
	if (!storedLines || storedLines.length < 2) return [name];
	const lines = zoneTitleLines(storedLines.join("\n"));
	return zoneTitleName(lines) === name ? lines : [name];
}

/**
 * The name size a stored label asks for: its `fontSize` when `sizeOverride`
 * is set, inside the limits. Undefined for a label fitted to its zone.
 */
export function zoneLabelNameSize(
	label?: { fontSize?: number; sizeOverride?: boolean } | null,
): number | undefined {
	if (!label?.sizeOverride || !label.fontSize || !Number.isFinite(label.fontSize)) return undefined;
	return clampZoneLabelNameSize(label.fontSize);
}

export function clampZoneLabelNameSize(size: number): number {
	const { min, max } = ZONE_LABEL_NAME_SIZE_LIMITS;
	return Math.min(max, Math.max(min, size));
}

const estimateWidth = (text: string, fontSize: number) => text.length * fontSize * 0.56;

/**
 * Lay out a zone's label so it fits the zone: type (small), name (larger,
 * bold) and capacity (small), with a light halo. Sizes shrink with a small
 * zone and stop growing in a large one. A zone too small for the small lines
 * shows the name alone; one too small for the name shows nothing (null).
 *
 * Under an icon the label is the name and capacity only, held small.
 */
export function layoutZoneLabel(request: ZoneLabelRequest): ZoneLabelLayout | null {
	const { name, width, height } = request;
	if (!name || !(width > 0) || !(height > 0)) return null;
	const measure = request.measure ?? estimateWidth;
	const underIcon = request.underIconSize !== undefined;
	const nameLines = request.nameLines?.length ? request.nameLines : [name];

	const text: Partial<Record<ZoneLabelRole, string>> = { name };
	if (request.typeName && !underIcon) text.type = request.typeName;
	if (request.title) text.title = request.title;
	if (request.capacity !== undefined && request.capacity !== null) {
		text.capacity = `Capacity: ${request.capacity}`;
	}
	if (request.status) text.status = request.status;

	const order: ZoneLabelRole[] = ["type", "name", "title", "capacity", "status"];
	const present = order.filter((role) => text[role] !== undefined);
	const linesOf = (role: ZoneLabelRole): string[] =>
		role === "name" ? nameLines : [text[role] ?? ""];
	const widestAt = (roles: ZoneLabelRole[], scale: number) => {
		let widest = 0;
		for (const role of roles) {
			for (const line of linesOf(role)) {
				widest = Math.max(widest, measure(line, BASE_FONT[role] * scale));
			}
		}
		return widest;
	};
	const blockHeight = (roles: ZoneLabelRole[]) => {
		let count = 0;
		let total = 0;
		for (const role of roles) {
			const lines = linesOf(role).length;
			count += lines;
			total += lines * BASE_FONT[role];
		}
		return total + (count - 1) * BASE_LINE_GAP;
	};
	const maxScale = underIcon
		? (request.underIconSize ?? 0) >= LARGE_ICON_SIZE
			? UNDER_LARGE_ICON_MAX_SCALE
			: UNDER_ICON_MAX_SCALE
		: MAX_SCALE;

	/** The scale at which these lines fit the zone. */
	const fit = (roles: ZoneLabelRole[]) => {
		const byWidth = (width * WIDTH_SHARE) / Math.max(MIN_FIT_WIDTH, widestAt(roles, 1));
		const byHeight =
			height / (FULL_LABEL_ZONE_HEIGHT * Math.max(1, blockHeight(roles) / FULL_LABEL_HEIGHT));
		return Math.min(byWidth, byHeight);
	};

	// Drop the status first, then the booking title, then every small line.
	const candidates: ZoneLabelRole[][] = [
		present,
		present.filter((role) => role !== "status"),
		present.filter((role) => role !== "status" && role !== "title"),
	];
	let roles: ZoneLabelRole[] | null = null;
	let scale = 0;
	const chosen =
		request.nameFontSize === undefined ? undefined : clampZoneLabelNameSize(request.nameFontSize);
	if (chosen !== undefined) {
		// A size the user set holds whatever the zone's shape; only the lines that come and go
		// with a booking give way when the block would outgrow the zone.
		scale = chosen / BASE_FONT.name;
		if (scale < MIN_FULL_SCALE) roles = ["name"];
		else roles = candidates.find((candidate) => fit(candidate) >= scale) ?? candidates[2];
	} else {
		for (const candidate of candidates) {
			scale = Math.min(fit(candidate), maxScale);
			if (scale >= MIN_FULL_SCALE) {
				roles = candidate;
				break;
			}
		}
		if (!roles) {
			roles = ["name"];
			scale = Math.min(
				(width * WIDTH_SHARE) / widestAt(roles, 1),
				(height * 0.5) / blockHeight(roles),
				MIN_FULL_SCALE,
			);
			if (BASE_FONT.name * scale < MIN_NAME_FONT) return null;
		}
	}

	const lines: ZoneLabelLine[] = [];
	for (const role of roles) {
		for (const line of linesOf(role)) {
			const fontSize = role === "name" && chosen !== undefined ? chosen : BASE_FONT[role] * scale;
			lines.push({ role, text: line, fontSize, bold: role === "name" });
		}
	}
	return {
		lines,
		lineGap: BASE_LINE_GAP * scale,
		width: widestAt(roles, scale),
		height: blockHeight(roles) * scale,
		scale,
		halo: {
			color: HALO_COLOR,
			alpha: HALO_ALPHA,
			width: Math.max(1.5, BASE_HALO_WIDTH * Math.min(1, scale)),
		},
	};
}

/** Centre of a label block hung under an icon whose centre is at `iconY`. */
export function zoneLabelCentreUnderIcon(
	iconY: number,
	iconSize: number,
	layout: Pick<ZoneLabelLayout, "lines" | "height" | "scale">,
): number {
	const firstLine = layout.lines[0]?.fontSize ?? 0;
	return iconY + iconSize / 2 + UNDER_ICON_DROP * layout.scale - firstLine / 2 + layout.height / 2;
}

/**
 * A map-space box as it is seen on screen under the map's view rotation:
 * across and down swap at 90° and 270°. Labels stay level on screen, so they
 * are fitted to this box.
 */
export function extentOnScreen(
	extent: { width: number; height: number },
	orientation = 0,
): { width: number; height: number } {
	const turn = ((Math.round(orientation) % 180) + 180) % 180;
	return turn === 90
		? { width: extent.height, height: extent.width }
		: { width: extent.width, height: extent.height };
}

/**
 * The room a zone gives its label, as seen on screen: the zone's width and
 * height through the label's centre, or its whole box when the label hangs
 * under an icon.
 */
export function zoneLabelRoom(
	polygon: Point[],
	centre: Point,
	options: { underIcon?: boolean; orientation?: number } = {},
): { width: number; height: number } {
	return extentOnScreen(
		options.underIcon
			? polygonExtent(polygon)
			: {
					width: getPolygonWidthAtY(polygon, centre.y),
					height: getPolygonHeightAtX(polygon, centre.x),
				},
		options.orientation,
	);
}

/**
 * Where a label with a stored centre is drawn while the map is turned. The
 * label stays level on screen, so a block placed for the unturned zone can
 * run past the zone's edge: the centre is moved the least distance that
 * keeps the block inside the zone's box. `block` is the label's size on
 * screen. A centre outside the box is left where it is, a block larger than
 * the box is centred on it, and an unturned map is never touched.
 */
export function holdLabelInZone(
	centre: Point,
	block: { width: number; height: number },
	polygon: Point[],
	orientation = 0,
	margin = 4,
): Point {
	if (((Math.round(orientation) % 360) + 360) % 360 === 0 || polygon.length < 3) return centre;
	const { minX, minY, maxX, maxY } = polygonBox(polygon);
	if (centre.x < minX || centre.x > maxX || centre.y < minY || centre.y > maxY) return centre;
	const onMap = extentOnScreen(block, orientation);
	const hold = (value: number, min: number, max: number, size: number) => {
		const low = min + size / 2 + margin;
		const high = max - size / 2 - margin;
		return low > high ? (min + max) / 2 : Math.min(high, Math.max(low, value));
	};
	return {
		x: hold(centre.x, minX, maxX, onMap.width),
		y: hold(centre.y, minY, maxY, onMap.height),
	};
}

function polygonBox(vertices: Point[]): { minX: number; minY: number; maxX: number; maxY: number } {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const vertex of vertices) {
		minX = Math.min(minX, vertex.x);
		minY = Math.min(minY, vertex.y);
		maxX = Math.max(maxX, vertex.x);
		maxY = Math.max(maxY, vertex.y);
	}
	return { minX, minY, maxX, maxY };
}

/** Width and height of a polygon's bounding box. */
export function polygonExtent(vertices: Point[]): { width: number; height: number } {
	const { minX, minY, maxX, maxY } = polygonBox(vertices);
	return vertices.length === 0
		? { width: 0, height: 0 }
		: { width: maxX - minX, height: maxY - minY };
}

export function polygonArea(vertices: Point[]): number {
	let area = 0;
	for (let i = 0; i < vertices.length; i++) {
		const next = vertices[(i + 1) % vertices.length];
		area += vertices[i].x * next.y - next.x * vertices[i].y;
	}
	return Math.abs(area / 2);
}

function nameWords(name: string): Set<string> {
	return new Set((name.toLowerCase().match(/[a-z]+/g) ?? []).filter((word) => word.length > 2));
}

export interface ZoneForAnchor {
	id: string;
	name: string;
	polygon: Point[];
	/** Drawn under the name when the zone is bookable. */
	capacity?: number | null;
	/** The name as drawn, when it runs over several lines. */
	nameLines?: string[];
	/** The name size the zone's label has been given, if any. */
	nameFontSize?: number;
}

export interface IconForAnchor {
	id: string;
	name: string;
	x: number;
	y: number;
	height: number;
}

export interface ZoneLabelAnchor {
	iconId: string;
	/** Size of the icon, which holds the label small. */
	iconSize: number;
	/** Centre of the zone's label block, under the icon. */
	x: number;
	y: number;
}

/**
 * For each zone, the icon that names it, and where the zone's label then
 * goes. An icon stands for one zone at most; zones are served in order.
 * `orientation` is the map's view rotation: the label is fitted to the zone
 * as seen on screen and hangs under the icon on screen, so "under" is turned
 * back into map coordinates. On a turned map it goes above the icon instead
 * when under it would run out of the zone and above would not.
 */
export function anchorZoneLabels(
	zones: ZoneForAnchor[],
	icons: IconForAnchor[],
	orientation = 0,
): Map<string, ZoneLabelAnchor> {
	const anchors = new Map<string, ZoneLabelAnchor>();
	const taken = new Set<string>();
	for (const zone of zones) {
		if (zone.polygon.length < 3) continue;
		const zoneWords = nameWords(zone.name);
		if (zoneWords.size === 0) continue;
		for (const icon of icons) {
			if (taken.has(icon.id)) continue;
			let shared = false;
			for (const word of nameWords(icon.name)) {
				if (zoneWords.has(word)) {
					shared = true;
					break;
				}
			}
			if (!shared || !pointInPolygon(icon, zone.polygon)) continue;

			const layout = layoutZoneLabel({
				name: zone.name,
				nameLines: zone.nameLines,
				nameFontSize: zone.nameFontSize,
				capacity: zone.capacity,
				...extentOnScreen(polygonExtent(zone.polygon), orientation),
				underIconSize: icon.height,
			});
			if (!layout) continue;
			taken.add(icon.id);
			const drop = Math.round(zoneLabelCentreUnderIcon(icon.y, icon.height, layout)) - icon.y;
			const angle = (orientation * Math.PI) / 180;
			const sin = Math.round(Math.sin(angle));
			const cos = Math.round(Math.cos(angle));
			const at = (distance: number) => ({
				x: icon.x + distance * sin,
				y: icon.y + distance * cos,
			});
			let side = 1;
			if (sin !== 0 || cos !== 1) {
				const reach = drop + layout.height / 2;
				const box = polygonBox(zone.polygon);
				const inside = (point: Point) =>
					point.x >= box.minX && point.x <= box.maxX && point.y >= box.minY && point.y <= box.maxY;
				if (!inside(at(reach)) && inside(at(-reach))) side = -1;
			}
			anchors.set(zone.id, { iconId: icon.id, iconSize: icon.height, ...at(side * drop) });
			break;
		}
	}
	return anchors;
}
