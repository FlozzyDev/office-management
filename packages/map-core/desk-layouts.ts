/**
 * Layout of a bookable piece: its box and where the seat node goes.
 *
 * A piece is a box of `width` x `height` pixels with one seat anchor, given
 * in pixels from the box centre. The node is one fixed size on every piece
 * and never scales with it. The label sits on the side of the box away from
 * the seat, or under the box when the node covers it.
 */

import { DEFAULT_MAP_METRICS, type Size } from "./metrics";

/** Diameter of the seat node in map pixels. */
export const SEAT_NODE_SIZE = DEFAULT_MAP_METRICS.seatNodeSize;

const LABEL_FONT_SIZE = 9;
const MIN_LABEL_FONT_SIZE = 6;
/** Width of one character as a share of the font size (the label ring estimate). */
const LABEL_CHAR_WIDTH = 0.6;

export type LabelPositionKey = 1 | 2 | 3;

export interface DeskLayout {
	/** The piece's box in pixels: the drawn size when one was given */
	width: number;
	height: number;
	/** Seat anchor in pixels from the box centre (mirrored when flipped) */
	seat: { x: number; y: number };
	/** The box again, top-left origin; the selection ring and group colour use it */
	baseRect: { x: number; y: number; width: number; height: number; rx: number };
	/** The node's square, top-left origin, centred on the seat */
	portrait: { x: number; y: number; width: number; height: number; rx: number };
	label: { fontSize: number; textAnchor: "start" | "middle" | "end" };
	/** Label spots, top-left origin. 2 is the default; 1 and 3 exist on pieces
	 *  whose seat is on the top edge, so a sideways piece can clear the node. */
	labelPositions: Partial<Record<LabelPositionKey, { x: number; y: number }>>;
	hasDynamicElements: true;
}

/**
 * Label position result. `x` / `y` are top-left-origin template pixels; the
 * label container is counter-rotated by `counterRotation` so the text stays
 * level on screen.
 */
export interface LabelPosition {
	x: number;
	y: number;
	fontSize: number;
	textAnchor: "start" | "middle" | "end";
	counterRotation: number;
	/** False when the text cannot fit the piece even at the smallest size. */
	visible: boolean;
}

/** Template fields the layout reads. */
export interface SeatTemplateLike {
	width: number;
	height: number;
	/** Pixels from the box centre. Absent = the centre. */
	seat_anchor?: { x: number; y: number } | null;
}

/**
 * Seat node centre in container-local pixels for a piece drawn at
 * `scaleX`/`scaleY` of its template size.
 */
export function computePortraitPosition(
	layout: DeskLayout,
	scaleX: number,
	scaleY: number,
): { x: number; y: number } {
	return { x: layout.seat.x * scaleX, y: layout.seat.y * scaleY };
}

/** Offsets that make a portrait drawn from `layout.portrait` land on (0, 0). */
export function getPortraitCenteringOffsets(layout: DeskLayout): {
	offsetX: number;
	offsetY: number;
} {
	return {
		offsetX: -(layout.portrait.x + layout.portrait.width / 2),
		offsetY: -(layout.portrait.y + layout.portrait.height / 2),
	};
}

export interface EffectiveLayoutOptions {
	/** Mirror the seat and the label spots left to right. */
	flip?: boolean;
	/** Drawn size of the placed piece. Absent = the template's own size. */
	size?: Size;
	/** Node diameter. Absent = the default node size. */
	nodeSize?: number;
}

/**
 * Build the layout of a piece from its box and seat anchor. With `size` the
 * box is the drawn size and the seat anchor moves in proportion; the node
 * and the label text keep their size.
 */
export function getEffectiveLayout(
	template: SeatTemplateLike,
	options: EffectiveLayoutOptions = {},
): DeskLayout {
	const width = options.size?.width ?? template.width;
	const height = options.size?.height ?? template.height;
	const scaleX = template.width > 0 ? width / template.width : 1;
	const scaleY = template.height > 0 ? height / template.height : 1;
	const sign = options.flip ? -1 : 1;
	const seat = {
		x: (template.seat_anchor?.x ?? 0) * sign * scaleX,
		y: (template.seat_anchor?.y ?? 0) * scaleY,
	};
	const nodeSize = options.nodeSize ?? SEAT_NODE_SIZE;
	const r = nodeSize / 2;
	const nodeCx = width / 2 + seat.x;
	const nodeCy = height / 2 + seat.y;
	const nodeTop = nodeCy - r;
	const nodeBottom = nodeCy + r;

	const labelPositions: DeskLayout["labelPositions"] = {};
	const roomBelow = height - nodeBottom;
	const roomAbove = nodeTop;
	if (Math.max(roomBelow, roomAbove) < LABEL_FONT_SIZE) {
		labelPositions[2] = { x: width / 2, y: height + LABEL_FONT_SIZE + 3 };
	} else if (roomBelow >= roomAbove) {
		const y = (nodeBottom + height) / 2;
		labelPositions[2] = { x: width / 2, y };
		if (Math.abs(seat.x) < 1) {
			labelPositions[1] = { x: width / 6, y };
			labelPositions[3] = { x: (width * 5) / 6, y };
		}
	} else {
		labelPositions[2] = { x: width / 2, y: nodeTop / 2 };
	}

	return {
		width,
		height,
		seat,
		baseRect: { x: 0, y: 0, width, height, rx: 4 },
		portrait: { x: nodeCx - r, y: nodeTop, width: nodeSize, height: nodeSize, rx: r },
		label: { fontSize: LABEL_FONT_SIZE, textAnchor: "middle" },
		labelPositions,
		hasDynamicElements: true,
	};
}

function normalizeRotation(rotation: number): number {
	return ((rotation % 360) + 360) % 360;
}

/**
 * Default label spot for a rotation: sideways pieces move the label to the
 * end that clears the node.
 *
 *   60°, 90°, 120°    → 3
 *   240°, 270°, 300°  → 1
 *   otherwise         → 2
 */
export function getDefaultLabelPosition(rotationDeg: number): LabelPositionKey {
	const r = normalizeRotation(Math.round(rotationDeg));
	if (r === 60 || r === 90 || r === 120) return 3;
	if (r === 240 || r === 270 || r === 300) return 1;
	return 2;
}

/**
 * Font size at which a desk label stays inside its piece. The text is level
 * on screen, so it runs along the piece's width, or its height when the
 * piece is turned sideways. It keeps the fixed size when it fits, shrinks to
 * fit down to 6 px, and below that it is not drawn (null).
 */
export function deskLabelFits(
	layout: Pick<DeskLayout, "width" | "height" | "label">,
	lines: readonly string[],
	totalRotation = 0,
): number | null {
	const longest = lines.reduce((max, line) => Math.max(max, line.length), 0);
	if (longest === 0) return layout.label.fontSize;
	const turn = normalizeRotation(totalRotation) % 180;
	const sideways = turn > 45 && turn < 135;
	const room = sideways ? layout.height : layout.width;
	const fitted = Math.floor((room / (longest * LABEL_CHAR_WIDTH)) * 2) / 2;
	if (fitted >= layout.label.fontSize) return layout.label.fontSize;
	return fitted >= MIN_LABEL_FONT_SIZE ? fitted : null;
}

/**
 * Label position for the piece's current rotation. A manual label offset is
 * applied by the renderer on top of this. With `lines` the font size is the
 * one that fits the piece (see `deskLabelFits`).
 */
export function getLabelPositionForRotation(
	layout: DeskLayout,
	visualRotation: number,
	mapOrientation = 0,
	lines?: readonly string[],
): LabelPosition {
	const totalRotation = normalizeRotation(visualRotation + mapOrientation);
	const requested = getDefaultLabelPosition(visualRotation);
	const pos = layout.labelPositions[requested] ?? layout.labelPositions[2];
	const fitted = lines ? deskLabelFits(layout, lines, totalRotation) : layout.label.fontSize;
	return {
		x: pos?.x ?? layout.width / 2,
		y: pos?.y ?? layout.height / 2,
		fontSize: fitted ?? MIN_LABEL_FONT_SIZE,
		textAnchor: layout.label.textAnchor,
		counterRotation: -totalRotation,
		visible: fitted !== null,
	};
}

/**
 * Where a placed piece's seat is on the map: the piece centre plus the
 * template's seat anchor, scaled to the drawn width, mirrored when flipped
 * and turned with the piece.
 */
export function seatPointOnMap(
	position: { x: number; y: number; rotation?: number; flip?: boolean; width?: number },
	template: SeatTemplateLike,
): { x: number; y: number } {
	const scale = position.width && template.width > 0 ? position.width / template.width : 1;
	const ax = (template.seat_anchor?.x ?? 0) * scale * (position.flip ? -1 : 1);
	const ay = (template.seat_anchor?.y ?? 0) * scale;
	const angle = ((position.rotation ?? 0) * Math.PI) / 180;
	return {
		x: Math.round(position.x + ax * Math.cos(angle) - ay * Math.sin(angle)),
		y: Math.round(position.y + ax * Math.sin(angle) + ay * Math.cos(angle)),
	};
}
