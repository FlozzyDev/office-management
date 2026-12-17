/**
 * Alignment and Distribution Utilities for Multi-Select
 *
 * Pure functions that calculate new positions for items after alignment or distribution.
 * Vertex alignment utilities for admin mode.
 */

import type { AlignDirection } from "@app/map-core";

export type { AlignDirection };

export interface ItemBounds {
	id: string;
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface PositionUpdate {
	id: string;
	x: number;
	y: number;
}

/**
 * Calculate new positions for items after alignment.
 * Returns array of { id, x, y } for items that need to move.
 *
 * @param items - Array of item bounds (position + dimensions)
 * @param direction - Alignment direction
 * @returns Array of position updates for items that moved
 */
export function alignItems(items: ItemBounds[], direction: AlignDirection): PositionUpdate[] {
	if (items.length < 2) return [];

	const results: PositionUpdate[] = [];
	let target: number;

	switch (direction) {
		case "left": {
			// Align all items so their left edges match the leftmost item
			target = Math.min(...items.map((item) => item.x - item.width / 2));
			for (const item of items) {
				const currentLeft = item.x - item.width / 2;
				const dx = target - currentLeft;
				if (Math.abs(dx) > 0.001) {
					results.push({ id: item.id, x: item.x + dx, y: item.y });
				}
			}
			break;
		}

		case "right": {
			// Align all items so their right edges match the rightmost item
			target = Math.max(...items.map((item) => item.x + item.width / 2));
			for (const item of items) {
				const currentRight = item.x + item.width / 2;
				const dx = target - currentRight;
				if (Math.abs(dx) > 0.001) {
					results.push({ id: item.id, x: item.x + dx, y: item.y });
				}
			}
			break;
		}

		case "top": {
			// Align all items so their top edges match the topmost item
			target = Math.min(...items.map((item) => item.y - item.height / 2));
			for (const item of items) {
				const currentTop = item.y - item.height / 2;
				const dy = target - currentTop;
				if (Math.abs(dy) > 0.001) {
					results.push({ id: item.id, x: item.x, y: item.y + dy });
				}
			}
			break;
		}

		case "bottom": {
			// Align all items so their bottom edges match the bottommost item
			target = Math.max(...items.map((item) => item.y + item.height / 2));
			for (const item of items) {
				const currentBottom = item.y + item.height / 2;
				const dy = target - currentBottom;
				if (Math.abs(dy) > 0.001) {
					results.push({ id: item.id, x: item.x, y: item.y + dy });
				}
			}
			break;
		}

		case "centerH": {
			// Align all items to horizontal center (average of all center X positions)
			const avgX = items.reduce((sum, item) => sum + item.x, 0) / items.length;
			for (const item of items) {
				const dx = avgX - item.x;
				if (Math.abs(dx) > 0.001) {
					results.push({ id: item.id, x: avgX, y: item.y });
				}
			}
			break;
		}

		case "centerV": {
			// Align all items to vertical center (average of all center Y positions)
			const avgY = items.reduce((sum, item) => sum + item.y, 0) / items.length;
			for (const item of items) {
				const dy = avgY - item.y;
				if (Math.abs(dy) > 0.001) {
					results.push({ id: item.id, x: item.x, y: avgY });
				}
			}
			break;
		}
	}

	return results;
}

/**
 * Calculate new positions for even distribution.
 * Distributes items evenly between the first and last item based on their current positions.
 * Requires 3+ items (with only 2, there's nothing to distribute).
 *
 * @param items - Array of item bounds (position + dimensions)
 * @param axis - Distribution axis ("horizontal" | "vertical")
 * @returns Array of position updates for items that moved
 */
export function distributeItems(
	items: ItemBounds[],
	axis: "horizontal" | "vertical",
): PositionUpdate[] {
	if (items.length < 3) return [];

	const results: PositionUpdate[] = [];

	if (axis === "horizontal") {
		// Sort by X position (left to right)
		const sorted = [...items].sort((a, b) => a.x - b.x);

		const first = sorted[0];
		const last = sorted[sorted.length - 1];

		// Calculate total width of all items
		const totalWidth = sorted.reduce((sum, item) => sum + item.width, 0);

		// Calculate available space between first and last item bounds
		const firstLeft = first.x - first.width / 2;
		const lastRight = last.x + last.width / 2;
		const availableSpace = lastRight - firstLeft - totalWidth;

		// Calculate spacing between items
		const spacing = availableSpace / (sorted.length - 1);

		// Position each item
		let currentX = firstLeft;
		for (let i = 0; i < sorted.length; i++) {
			const item = sorted[i];
			const newX = currentX + item.width / 2;
			if (Math.abs(newX - item.x) > 0.001) {
				results.push({ id: item.id, x: newX, y: item.y });
			}
			currentX += item.width + spacing;
		}
	} else {
		// Sort by Y position (top to bottom)
		const sorted = [...items].sort((a, b) => a.y - b.y);

		const first = sorted[0];
		const last = sorted[sorted.length - 1];

		// Calculate total height of all items
		const totalHeight = sorted.reduce((sum, item) => sum + item.height, 0);

		// Calculate available space between first and last item bounds
		const firstTop = first.y - first.height / 2;
		const lastBottom = last.y + last.height / 2;
		const availableSpace = lastBottom - firstTop - totalHeight;

		// Calculate spacing between items
		const spacing = availableSpace / (sorted.length - 1);

		// Position each item
		let currentY = firstTop;
		for (let i = 0; i < sorted.length; i++) {
			const item = sorted[i];
			const newY = currentY + item.height / 2;
			if (Math.abs(newY - item.y) > 0.001) {
				results.push({ id: item.id, x: item.x, y: newY });
			}
			currentY += item.height + spacing;
		}
	}

	return results;
}
