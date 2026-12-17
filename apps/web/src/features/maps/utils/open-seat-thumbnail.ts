/**
 * Palette thumbnail of a bookable piece: the art with the "open seat" node
 * (white circle, green ring, "+") drawn at the seat anchor, as a freshly
 * placed piece shows on the map.
 *
 * Palette only. The canvas draws the node itself from the same anchor.
 */

import { SEAT_NODE_SIZE, prepareSpaceVisualSvg } from "@app/map-core";

interface SeatThumbnailTemplate {
	svg_data: string;
	width: number;
	height: number;
	seat_anchor?: { x: number; y: number } | null;
}

export function buildOpenSeatThumbnailSvg(template: SeatThumbnailTemplate): string {
	const svg = prepareSpaceVisualSvg(template.svg_data);
	const close = svg.lastIndexOf("</svg>");
	if (close === -1) return svg;

	const cx = template.width / 2 + (template.seat_anchor?.x ?? 0);
	const cy = template.height / 2 + (template.seat_anchor?.y ?? 0);
	// A piece smaller than the node (the Spot) still shows the whole ring.
	const r = Math.min(SEAT_NODE_SIZE / 2, Math.min(template.width, template.height) / 2 - 2);
	if (r <= 0) return svg;

	const strokeW = (4 * r) / 21;
	const arm = r * 0.9;
	const thick = r * 0.22;
	const node =
		`<circle cx="${cx}" cy="${cy}" r="${r}" fill="#FFFFFF" stroke="#22C55E" stroke-width="${strokeW}"/>` +
		`<rect x="${cx - arm / 2}" y="${cy - thick / 2}" width="${arm}" height="${thick}" rx="${thick / 2}" fill="#2A2925"/>` +
		`<rect x="${cx - thick / 2}" y="${cy - arm / 2}" width="${thick}" height="${arm}" rx="${thick / 2}" fill="#2A2925"/>`;

	return `${svg.slice(0, close)}${node}${svg.slice(close)}`;
}
