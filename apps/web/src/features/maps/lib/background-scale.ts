export const BACKGROUND_SCALE_MIN = 0.05;
export const BACKGROUND_SCALE_MAX = 10;
export const BACKGROUND_SCALE_STEP = 0.01;

/** Clamp a picture scale to the allowed range and round it to two decimals.
 * A value that is not a finite number yields `fallback`. */
export function clampBackgroundScale(value: number, fallback = 1): number {
	if (!Number.isFinite(value)) return fallback;
	const clamped = Math.min(BACKGROUND_SCALE_MAX, Math.max(BACKGROUND_SCALE_MIN, value));
	return Math.round(clamped * 100) / 100;
}

export function isBackgroundScaleInRange(value: number): boolean {
	return Number.isFinite(value) && value >= BACKGROUND_SCALE_MIN && value <= BACKGROUND_SCALE_MAX;
}

export const BACKGROUND_OFFSET_LIMIT = 50000;

/** Clamp a picture offset (map pixels) to the allowed range and round it to
 * a whole pixel. A value that is not a finite number yields `fallback`. */
export function clampBackgroundOffset(value: number, fallback = 0): number {
	if (!Number.isFinite(value)) return fallback;
	const clamped = Math.min(BACKGROUND_OFFSET_LIMIT, Math.max(-BACKGROUND_OFFSET_LIMIT, value));
	const rounded = Math.round(clamped);
	return rounded === 0 ? 0 : rounded;
}
