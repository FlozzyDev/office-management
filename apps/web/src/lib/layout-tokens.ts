/**
 * Mirror of the CSS layout tokens defined in `styles/_layout-tokens.css`.
 *
 * Components doing pixel math (PixiJS canvas fitting, viewport offset
 * calculations) read tokens through these helpers so the math stays in sync
 * with the CSS — including responsive bumps from media queries.
 *
 * The hardcoded values are SSR / pre-mount fallbacks. The CSS file is the
 * source of truth at runtime.
 */

const REM_PX = 16;

const FALLBACK_PX = {
	"--topnav-h": 68,
	"--sidebar-w": 288,
	"--sidebar-w-collapsed": 48,
	"--sidebar-detail-w": 320,
	"--sidebar-settings-w": 480,
	"--maps-panel-inset-detail": 352,
	"--maps-panel-inset-settings": 512,
} as const;

type LayoutTokenName = keyof typeof FALLBACK_PX;

export function readLayoutTokenPx(name: LayoutTokenName): number {
	const fallback = FALLBACK_PX[name];
	if (typeof window === "undefined") return fallback;
	const raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
	if (!raw) return fallback;
	if (raw.endsWith("rem")) return Number.parseFloat(raw) * REM_PX;
	if (raw.endsWith("px")) return Number.parseFloat(raw);
	const n = Number.parseFloat(raw);
	return Number.isFinite(n) ? n : fallback;
}

export const TOPNAV_HEIGHT_FALLBACK_PX = FALLBACK_PX["--topnav-h"];
