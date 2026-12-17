/**
 * Deferred tap-selection for touch input.
 *
 * On mouse, entities select on pointerdown (deliberate cursor). On touch,
 * pointerdown also fires when a pan or pinch STARTS on an entity — selecting
 * immediately would open panels on every pan-over-a-desk. So touch selection
 * is a two-phase gesture: renderers REGISTER a tap candidate on touch
 * pointerdown, and the pan/zoom layer COMMITS it on a clean release (no
 * movement past slop, no second finger) or CANCELS it otherwise.
 *
 * Module-level (like cursor-tracker.ts) — one candidate at a time, which
 * matches reality: one primary touch starts one gesture.
 */

let candidate: (() => void) | null = null;

/** Called by renderers on touch pointerdown over a selectable entity. */
export function registerTapCandidate(commit: () => void): void {
	candidate = commit;
}

/** Called when the gesture turns into a pan (slop exceeded) or pinch. */
export function cancelTapCandidate(): void {
	candidate = null;
}

/** Called on clean single-finger release — fires the pending selection. */
export function commitTapCandidate(): void {
	const commit = candidate;
	candidate = null;
	if (commit) commit();
}
