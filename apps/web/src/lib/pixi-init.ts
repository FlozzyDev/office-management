/**
 * Lazy PixiJS Asset Initialization
 *
 * Waits for the canvas font (Nunito, when installed) on demand when a map
 * component first mounts, NOT at app startup.
 *
 * Safe to call multiple times - only initializes once.
 */

/** The Nunito weights canvas labels use. */
const CANVAS_FONT_WEIGHTS = [400, 600, 700];

let initPromise: Promise<void> | null = null;

// Reset singleton on HMR to prevent stale module context leaks
if (import.meta.hot) {
	import.meta.hot.dispose(() => {
		initPromise = null;
	});
}

/**
 * Reset the initialization singleton so the next call to
 * ensurePixiInitialized() will re-run from scratch.
 *
 * Must be called during canvas cleanup (usePixiApp unmount) so that
 * a subsequent mount re-runs initialization from scratch.
 */
export function resetPixiInitialization(): void {
	initPromise = null;
}

export async function ensurePixiInitialized(): Promise<void> {
	if (initPromise) return initPromise;

	initPromise = (async () => {
		try {
			// Canvas text is rasterised once; it must not be drawn before its font is in.
			await Promise.all(
				CANVAS_FONT_WEIGHTS.map((weight) => document.fonts.load(`${weight} 12px Nunito`)),
			);
		} catch {
			// Continue with fallback fonts
		}
	})();

	return initPromise;
}
