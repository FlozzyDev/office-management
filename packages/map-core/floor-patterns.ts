/**
 * Floor Patterns — vector floor material catalog.
 *
 * Each floor is a seamless SVG tile authored at world scale (16 px ≈
 * 0.25 m) and rasterized at TEXTURE_SCALE oversample by the canvas
 * renderer, so floors stay crisp at any zoom and never ship as binary
 * assets. Patterns are grouped into picker categories and each ships color
 * variants driven purely by palette maps — add/adjust floors by editing
 * this file only.
 *
 * Persisted as `trace.floor_texture_key = "<patternKey>.<variantKey>"`
 * (e.g. "planks.oak"). Unknown/legacy keys resolve to null and the canvas
 * falls back to the solid default fill.
 *
 * Design rules (keep floors readable):
 * - Low contrast: 2–4 tones per pattern, close in value — desks, labels,
 *   and section fills must stay legible on top.
 * - Anti-tiling: stagger seams and vary tones inside the tile so the
 *   repeat isn't obvious; keep features away from tile edges when they
 *   can't wrap (blur blobs).
 * - Real-world scale: plank/tile sizes anchor to 16 px ≈ 0.25 m.
 */

// ─── Types ──────────────────────────────────────────────────────────────────

export const FLOOR_PATTERN_CATEGORIES = ["Wood", "Carpet", "Tile", "Concrete", "Parking"] as const;

export type FloorPatternCategory = (typeof FLOOR_PATTERN_CATEGORIES)[number];

export interface FloorPatternVariant {
	key: string;
	name: string;
	/** Representative color — picker swatch + canvas fallback fill while the texture rasterizes. */
	swatch: string;
	/** Named palette slots consumed by the pattern's buildSvg. */
	colors: Record<string, string>;
}

export interface FloorPattern {
	key: string;
	name: string;
	category: FloorPatternCategory;
	/** World-px size of one seamless tile (16 px ≈ 0.25 m). */
	tileW: number;
	tileH: number;
	variants: FloorPatternVariant[];
	buildSvg: (colors: Record<string, string>) => string;
}

// ─── SVG builders ───────────────────────────────────────────────────────────

const svgOpen = (w: number, h: number) =>
	`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">`;

/**
 * Wood-look planks (LVT style). 16px (0.25m) wide × 96px (1.5m) long planks
 * running horizontally, seams staggered in thirds so no two neighboring rows
 * break in the same place. One vertical seam per row per tile period keeps
 * the tile seamless.
 */
function buildPlanks(c: Record<string, string>): string {
	const rows = [
		{ tone: c.t1, seamX: 0 },
		{ tone: c.t2, seamX: 64 },
		{ tone: c.t3, seamX: 32 },
		{ tone: c.t2, seamX: 80 },
		{ tone: c.t1, seamX: 16 },
		{ tone: c.t3, seamX: 48 },
	];
	const parts: string[] = [svgOpen(96, 96)];
	rows.forEach((row, i) => {
		const y = i * 16;
		parts.push(`<rect x="0" y="${y}" width="96" height="16" fill="${row.tone}"/>`);
		// Plank edge (row boundary) — thin, calm.
		parts.push(`<rect x="0" y="${y}" width="96" height="0.75" fill="${c.seam}" opacity="0.3"/>`);
		// End seam for this row's plank.
		parts.push(
			`<rect x="${row.seamX}" y="${y}" width="0.75" height="16" fill="${c.seam}" opacity="0.45"/>`,
		);
	});
	parts.push("</svg>");
	return parts.join("");
}

/**
 * Carpet tiles — the modern-office classic. 32px (0.5m) squares in a
 * two-tone checker; a faint diagonal gradient alternates direction per
 * square to read as quarter-turned pile without adding visual noise.
 */
function buildCarpetTiles(c: Record<string, string>): string {
	const squares = [
		{ x: 0, y: 0, tone: c.a, grad: "cpA" },
		{ x: 32, y: 0, tone: c.b, grad: "cpB" },
		{ x: 0, y: 32, tone: c.b, grad: "cpB" },
		{ x: 32, y: 32, tone: c.a, grad: "cpA" },
	];
	const parts: string[] = [
		svgOpen(64, 64),
		`<defs>
			<linearGradient id="cpA" x1="0" y1="0" x2="1" y2="1">
				<stop offset="0" stop-color="#000000" stop-opacity="0.06"/>
				<stop offset="1" stop-color="#000000" stop-opacity="0"/>
			</linearGradient>
			<linearGradient id="cpB" x1="1" y1="0" x2="0" y2="1">
				<stop offset="0" stop-color="#000000" stop-opacity="0.06"/>
				<stop offset="1" stop-color="#000000" stop-opacity="0"/>
			</linearGradient>
		</defs>`,
	];
	for (const s of squares) {
		parts.push(`<rect x="${s.x}" y="${s.y}" width="32" height="32" fill="${s.tone}"/>`);
		parts.push(`<rect x="${s.x}" y="${s.y}" width="32" height="32" fill="url(#${s.grad})"/>`);
	}
	// Hairline tile seams (wrap-consistent: drawn on each square's top/left edge).
	for (const s of squares) {
		parts.push(
			`<rect x="${s.x}" y="${s.y}" width="32" height="0.5" fill="${c.seam}" opacity="0.14"/>`,
		);
		parts.push(
			`<rect x="${s.x}" y="${s.y}" width="0.5" height="32" fill="${c.seam}" opacity="0.14"/>`,
		);
	}
	parts.push("</svg>");
	return parts.join("");
}

/**
 * Porcelain tile. 32px (0.5m ≈ 20") tiles — standard commercial format —
 * with a thin grout line, rows offset by a half tile; slight per-tile tone
 * jitter breaks the grid.
 */
function buildPorcelain(c: Record<string, string>): string {
	const inset = 0.4; // grout shows through as the background
	const parts: string[] = [svgOpen(64, 64), `<rect width="64" height="64" fill="${c.grout}"/>`];
	const tile = (x: number, y: number, tone: string) =>
		parts.push(
			`<rect x="${x + inset}" y="${y + inset}" width="${32 - inset * 2}" height="${32 - inset * 2}" fill="${tone}"/>`,
		);
	// Row 1: seams at x = 0, 32.
	tile(0, 0, c.t1);
	tile(32, 0, c.t2);
	// Row 2: offset half a tile — the wrapping tile is drawn twice (same tone).
	tile(16, 32, c.t3);
	tile(48, 32, c.t1);
	tile(-16, 32, c.t1);
	parts.push("</svg>");
	return parts.join("");
}

/**
 * Polished concrete. Soft blurred tonal blobs kept away from tile edges
 * (blur can't wrap), plus a fine speckle. Very low contrast.
 */
function buildConcrete(c: Record<string, string>): string {
	const speckles: string[] = [];
	// Deterministic scatter — co-prime steps avoid visible alignment.
	for (let i = 0; i < 16; i++) {
		const x = ((i * 53 + 19) % 148) + 6;
		const y = ((i * 97 + 41) % 148) + 6;
		const r = 0.7 + (i % 3) * 0.35;
		const tone = i % 2 === 0 ? c.dark : c.light;
		speckles.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${tone}" opacity="0.3"/>`);
	}
	return [
		svgOpen(160, 160),
		`<rect width="160" height="160" fill="${c.base}"/>`,
		`<defs><filter id="cb" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7"/></filter></defs>`,
		`<g filter="url(#cb)" opacity="0.32">`,
		`<ellipse cx="48" cy="40" rx="26" ry="18" fill="${c.light}"/>`,
		`<ellipse cx="118" cy="96" rx="30" ry="20" fill="${c.light}"/>`,
		`<ellipse cx="70" cy="122" rx="22" ry="15" fill="${c.light}"/>`,
		`<ellipse cx="100" cy="46" rx="24" ry="16" fill="${c.dark}"/>`,
		`<ellipse cx="42" cy="92" rx="20" ry="14" fill="${c.dark}"/>`,
		`<ellipse cx="122" cy="130" rx="17" ry="11" fill="${c.dark}"/>`,
		"</g>",
		...speckles,
		"</svg>",
	].join("");
}

/**
 * Asphalt / parking deck. Aggregate speckle over a flat base with a couple
 * of faint blurred patches for tonal drift.
 */
function buildAsphalt(c: Record<string, string>): string {
	const speckles: string[] = [];
	for (let i = 0; i < 42; i++) {
		const x = ((i * 53 + 11) % 122) + 3;
		const y = ((i * 97 + 29) % 122) + 3;
		const r = 0.6 + (i % 4) * 0.3;
		const tone = i % 3 === 0 ? c.dark : c.light;
		speckles.push(`<circle cx="${x}" cy="${y}" r="${r}" fill="${tone}" opacity="0.4"/>`);
	}
	return [
		svgOpen(128, 128),
		`<rect width="128" height="128" fill="${c.base}"/>`,
		`<defs><filter id="ab" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="6"/></filter></defs>`,
		`<g filter="url(#ab)" opacity="0.1">`,
		`<ellipse cx="44" cy="52" rx="26" ry="18" fill="${c.light}"/>`,
		`<ellipse cx="94" cy="90" rx="24" ry="16" fill="${c.dark}"/>`,
		"</g>",
		...speckles,
		"</svg>",
	].join("");
}

// ─── Catalog ────────────────────────────────────────────────────────────────

export const FLOOR_PATTERNS: FloorPattern[] = [
	{
		key: "planks",
		name: "Wood Planks",
		category: "Wood",
		tileW: 96,
		tileH: 96,
		buildSvg: buildPlanks,
		variants: [
			{
				key: "oak",
				name: "Oak",
				swatch: "#D9BC93",
				colors: { t1: "#D9BC93", t2: "#D2B489", t3: "#DFC49E", seam: "#8A6F4D" },
			},
			{
				key: "walnut",
				name: "Walnut",
				swatch: "#8A6A4F",
				colors: { t1: "#8A6A4F", t2: "#816248", t3: "#937257", seam: "#4A3826" },
			},
			{
				key: "ash",
				name: "Ash",
				swatch: "#D9CFC0",
				colors: { t1: "#D9CFC0", t2: "#D2C7B6", t3: "#E0D7C9", seam: "#9A8F7D" },
			},
			{
				key: "honey",
				name: "Honey",
				swatch: "#CFA76B",
				colors: { t1: "#CFA76B", t2: "#C79E60", t3: "#D7B078", seam: "#8F6E3E" },
			},
		],
	},
	{
		key: "carpetTiles",
		name: "Carpet Tiles",
		category: "Carpet",
		tileW: 64,
		tileH: 64,
		buildSvg: buildCarpetTiles,
		variants: [
			{
				key: "sage",
				name: "Sage",
				swatch: "#B7C5AD",
				colors: { a: "#B7C5AD", b: "#AEBDA3", seam: "#5C6B52" },
			},
			{
				key: "warmGray",
				name: "Warm Gray",
				swatch: "#C8C3BA",
				colors: { a: "#C8C3BA", b: "#C0BBB1", seam: "#6E695F" },
			},
			{
				key: "slateBlue",
				name: "Slate Blue",
				swatch: "#AEBDC9",
				colors: { a: "#AEBDC9", b: "#A4B4C1", seam: "#54636F" },
			},
			{
				key: "sand",
				name: "Sand",
				swatch: "#D6CBB8",
				colors: { a: "#D6CBB8", b: "#CEC2AD", seam: "#7C7159" },
			},
		],
	},
	{
		key: "porcelain",
		name: "Porcelain Tile",
		category: "Tile",
		tileW: 64,
		tileH: 64,
		buildSvg: buildPorcelain,
		variants: [
			{
				key: "cream",
				name: "Cream",
				swatch: "#E3DDD1",
				colors: { t1: "#E3DDD1", t2: "#DFD8CB", t3: "#E7E1D6", grout: "#C6BEAF" },
			},
			{
				key: "greige",
				name: "Greige",
				swatch: "#D6CFC4",
				colors: { t1: "#D6CFC4", t2: "#D1CABE", t3: "#DBD4C9", grout: "#ABA294" },
			},
			{
				key: "lightGray",
				name: "Light Gray",
				swatch: "#D6D6D2",
				colors: { t1: "#D6D6D2", t2: "#D1D1CC", t3: "#DBDBD7", grout: "#A6A6A1" },
			},
			{
				key: "slate",
				name: "Slate",
				swatch: "#A8ACA7",
				colors: { t1: "#A8ACA7", t2: "#A2A6A1", t3: "#AFB3AE", grout: "#787C77" },
			},
		],
	},
	{
		key: "concrete",
		name: "Polished Concrete",
		category: "Concrete",
		tileW: 160,
		tileH: 160,
		buildSvg: buildConcrete,
		variants: [
			{
				key: "natural",
				name: "Natural",
				swatch: "#CFC9BE",
				colors: { base: "#CFC9BE", light: "#D9D3C9", dark: "#C3BCAF" },
			},
			{
				key: "coolGray",
				name: "Cool Gray",
				swatch: "#C9C9C6",
				colors: { base: "#C9C9C6", light: "#D3D3D0", dark: "#BCBCB8" },
			},
			{
				key: "cream",
				name: "Cream",
				swatch: "#DAD2C2",
				colors: { base: "#DAD2C2", light: "#E3DCCE", dark: "#CEC5B2" },
			},
		],
	},
	{
		key: "asphalt",
		name: "Asphalt",
		category: "Parking",
		tileW: 128,
		tileH: 128,
		buildSvg: buildAsphalt,
		variants: [
			{
				key: "lot",
				name: "Parking Lot",
				swatch: "#8B8781",
				colors: { base: "#8B8781", light: "#A09C95", dark: "#716D66" },
			},
			{
				key: "fresh",
				name: "Fresh Seal",
				swatch: "#7B7873",
				colors: { base: "#7B7873", light: "#8F8C86", dark: "#63605B" },
			},
			{
				key: "garage",
				name: "Garage Deck",
				swatch: "#C4C1BA",
				colors: { base: "#C4C1BA", light: "#D1CEC8", dark: "#B0ADA5" },
			},
		],
	},
];

// ─── Key helpers ────────────────────────────────────────────────────────────

/** Composite persisted key: "<patternKey>.<variantKey>". */
export function floorPatternKeyOf(pattern: FloorPattern, variant: FloorPatternVariant): string {
	return `${pattern.key}.${variant.key}`;
}

export interface ResolvedFloorPattern {
	pattern: FloorPattern;
	variant: FloorPatternVariant;
}

/**
 * Resolve a persisted floor texture key. Returns null for unknown/legacy
 * keys (e.g. the old raster catalog's "wood") — callers fall back to the
 * solid default fill.
 */
export function resolveFloorPatternKey(
	key: string | null | undefined,
): ResolvedFloorPattern | null {
	if (!key) return null;
	const [patternKey, variantKey] = key.split(".");
	const pattern = FLOOR_PATTERNS.find((p) => p.key === patternKey);
	if (!pattern) return null;
	const variant = pattern.variants.find((v) => v.key === variantKey) ?? pattern.variants[0];
	if (!variant) return null;
	return { pattern, variant };
}

/** Build the seamless tile SVG markup for a pattern + variant. */
export function buildFloorPatternSvg(resolved: ResolvedFloorPattern): string {
	return resolved.pattern.buildSvg(resolved.variant.colors);
}

/** Data URI for picker thumbnails (vector — crisp at any display size). */
export function floorPatternDataUri(resolved: ResolvedFloorPattern): string {
	return `data:image/svg+xml;utf8,${encodeURIComponent(buildFloorPatternSvg(resolved))}`;
}
