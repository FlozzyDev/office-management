export interface FitInsets {
	top: number;
	right: number;
	bottom: number;
	left: number;
}

export const NO_FIT_INSETS: FitInsets = { top: 0, right: 0, bottom: 0, left: 0 };

/** Gap between the map and the edge of the free area, in screen pixels. */
export const FIT_PADDING = 40;

/** A side rail or panel wider than this share of the window is ignored, so a narrow window keeps a usable map. */
const MAX_SIDE_SHARE = 1 / 3;

/**
 * The screen area a fitted map must stay clear of. Furniture marks itself
 * with `data-fit-inset="top" | "left" | "bottom" | "right"`: the top nav and
 * the options bar, the left rail (info card, function panel), the edit
 * drawer, the timeline card while it is up, the detail and edit panels on
 * the right while one is open.
 */
export function measureFitInsets(): FitInsets {
	const insets = { ...NO_FIT_INSETS };
	for (const el of document.querySelectorAll<HTMLElement>("[data-fit-inset]")) {
		const rect = el.getBoundingClientRect();
		if (rect.width === 0 || rect.height === 0) continue;
		const side = el.dataset.fitInset;
		if (side === "top") insets.top = Math.max(insets.top, rect.bottom);
		else if (side === "left") insets.left = Math.max(insets.left, rect.right);
		else if (side === "bottom")
			insets.bottom = Math.max(insets.bottom, window.innerHeight - rect.top);
		else if (side === "right") insets.right = Math.max(insets.right, window.innerWidth - rect.left);
	}
	const maxSide = window.innerWidth * MAX_SIDE_SHARE;
	if (insets.left > maxSide) insets.left = 0;
	if (insets.right > maxSide) insets.right = 0;
	return insets;
}
