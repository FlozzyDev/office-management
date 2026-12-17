/**
 * Module-level clipboard for copy/paste of spaces, icons, and objects.
 *
 * Stores item data relative to the center of the copied selection.
 * On paste, items are placed at their original offsets from center + a paste offset.
 */

export interface ClipboardItem {
	type: "space" | "icon" | "object";
	templateId: string;
	/** Offset from the selection center */
	offsetX: number;
	offsetY: number;
	rotation?: number;
	flip?: boolean;
	width?: number;
	height?: number;
	/** Manual label drag: world-pixel offset from the desk's center. */
	labelOffset?: { dx: number; dy: number };
}

interface ClipboardState {
	items: ClipboardItem[];
	/** Original center of the copied selection */
	centerX: number;
	centerY: number;
}

let clipboard: ClipboardState | null = null;

/** Paste offset added each time paste is called (prevents stacking) */
const PASTE_OFFSET = 20;
let pasteCount = 0;

/**
 * Store items in the clipboard for later pasting.
 */
export function copyToClipboard(items: ClipboardItem[]): void {
	if (items.length === 0) return;

	// Compute center of all items
	let sumX = 0;
	let sumY = 0;
	for (const item of items) {
		sumX += item.offsetX;
		sumY += item.offsetY;
	}
	const centerX = sumX / items.length;
	const centerY = sumY / items.length;

	// Store items with offsets relative to center
	clipboard = {
		items: items.map((item) => ({
			...item,
			offsetX: item.offsetX - centerX,
			offsetY: item.offsetY - centerY,
		})),
		centerX,
		centerY,
	};
	pasteCount = 0;
}

/**
 * Get clipboard items with positions offset for pasting.
 * Returns null if clipboard is empty.
 *
 * If `cursorPos` is provided, items are anchored at the cursor — the
 * selection's center lands at the cursor and items keep their relative
 * offsets (rotations preserved). This is the primary paste UX. The
 * stacking-offset fallback (paste-without-cursor) is retained for the
 * rare case where the cursor isn't over the canvas yet.
 */
export function getClipboardForPaste(cursorPos?: { x: number; y: number } | null): {
	items: Array<ClipboardItem & { pasteX: number; pasteY: number }>;
} | null {
	if (!clipboard || clipboard.items.length === 0) return null;

	if (cursorPos) {
		// Cursor-anchored paste: don't bump pasteCount (each paste at the
		// cursor stands on its own; user controls position with the mouse).
		return {
			items: clipboard.items.map((item) => ({
				...item,
				pasteX: cursorPos.x + item.offsetX,
				pasteY: cursorPos.y + item.offsetY,
			})),
		};
	}

	pasteCount++;
	const offset = PASTE_OFFSET * pasteCount;

	const { centerX, centerY } = clipboard;
	return {
		items: clipboard.items.map((item) => ({
			...item,
			pasteX: centerX + item.offsetX + offset,
			pasteY: centerY + item.offsetY + offset,
		})),
	};
}

/**
 * Check if clipboard has items.
 */
export function hasClipboardItems(): boolean {
	return clipboard !== null && clipboard.items.length > 0;
}

/**
 * Clear the clipboard.
 */
export function clearClipboard(): void {
	clipboard = null;
	pasteCount = 0;
}
