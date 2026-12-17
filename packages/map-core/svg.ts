/**
 * SVG string surgery — parsing template markup and rewriting it before it
 * becomes a texture.
 *
 * Every function here is a PURE STRING TRANSFORM: regex in, string out. No
 * DOMParser, no `document`, no canvas. That's what lets it run in the
 * browser (Blob → <img> → canvas → PIXI.Texture) and be unit-tested in plain Node.
 */

import { type ObjectThemeId, getObjectTheme } from "@app/core-domain";

// ── Label parsing ───────────────────────────────────────────────────────

/** SVG text-anchor valid values */
export type SvgTextAnchor = "start" | "middle" | "end" | "inherit";

/** SVG dominant-baseline valid values */
export type SvgDominantBaseline =
	| "auto"
	| "alphabetic"
	| "hanging"
	| "ideographic"
	| "mathematical"
	| "middle"
	| "central"
	| "text-after-edge"
	| "text-before-edge"
	| "inherit";

export interface LabelInfo {
	x: number;
	y: number;
	fontSize: number;
	textAnchor: SvgTextAnchor;
	dominantBaseline: SvgDominantBaseline;
}

/**
 * Strip the built-in label element from an SVG.
 * Used when rendering labels separately for proper font support.
 */
export function stripLabelFromSvg(svg: string): string {
	return svg.replace(/<text[^>]*id=["'](?:label|Label)["'][^>]*>.*?<\/text>/s, "");
}

/**
 * Extract native size from an SVG's viewBox or width/height attributes.
 */
export function getSvgNativeSize(svgData: string): { width: number; height: number } | null {
	// Try viewBox first
	const viewBoxMatch = svgData.match(/viewBox=["']([^"']+)["']/i);
	if (viewBoxMatch) {
		const parts = viewBoxMatch[1]
			.trim()
			.split(/[\s,]+/)
			.map(Number);
		if (parts.length === 4 && parts.every((n) => !Number.isNaN(n))) {
			return { width: parts[2], height: parts[3] };
		}
	}

	// Fall back to width/height attributes
	const widthMatch = svgData.match(/width=["'](\d+(?:\.\d+)?)/);
	const heightMatch = svgData.match(/height=["'](\d+(?:\.\d+)?)/);
	if (widthMatch && heightMatch) {
		return {
			width: Number.parseFloat(widthMatch[1]),
			height: Number.parseFloat(heightMatch[1]),
		};
	}

	return null;
}

/**
 * Extract label positioning info from an SVG template.
 * Parses the `<text id="label">` and `<tspan>` elements to get exact
 * coordinates — the original designer-specified x, y, fontSize, and text
 * alignment.
 */
export function extractLabelInfo(svgData: string): LabelInfo | null {
	// Check if SVG has a label element
	if (!svgData.includes('id="label"') && !svgData.includes('id="Label"')) {
		return null;
	}

	// Extract font-size from <text> element
	const fontSizeMatch = svgData.match(
		/<text[^>]*id=["'](?:label|Label)["'][^>]*font-size=["'](\d+(?:\.\d+)?)["']/i,
	);
	const fontSize = fontSizeMatch ? Number.parseFloat(fontSizeMatch[1]) : 12;

	// Extract text-anchor from <text> element (SVG default: "start" = left-aligned)
	const textAnchorMatch = svgData.match(
		/<text[^>]*id=["'](?:label|Label)["'][^>]*text-anchor=["']([^"']+)["']/i,
	);
	const rawTextAnchor = textAnchorMatch ? textAnchorMatch[1] : "start";
	const textAnchor: SvgTextAnchor =
		rawTextAnchor === "start" ||
		rawTextAnchor === "middle" ||
		rawTextAnchor === "end" ||
		rawTextAnchor === "inherit"
			? rawTextAnchor
			: "start";

	// Extract dominant-baseline from <text> element (SVG default: "auto")
	const dominantBaselineMatch = svgData.match(
		/<text[^>]*id=["'](?:label|Label)["'][^>]*dominant-baseline=["']([^"']+)["']/i,
	);
	const rawDominantBaseline = dominantBaselineMatch ? dominantBaselineMatch[1] : "auto";
	const validBaselines: SvgDominantBaseline[] = [
		"auto",
		"alphabetic",
		"hanging",
		"ideographic",
		"mathematical",
		"middle",
		"central",
		"text-after-edge",
		"text-before-edge",
		"inherit",
	];
	const dominantBaseline: SvgDominantBaseline = validBaselines.includes(
		rawDominantBaseline as SvgDominantBaseline,
	)
		? (rawDominantBaseline as SvgDominantBaseline)
		: "auto";

	// Extract x and y from <tspan> element inside the label text
	const tspanXMatch = svgData.match(
		/<text[^>]*id=["'](?:label|Label)["'][^>]*>.*?<tspan[^>]*x=["']([^"']+)["']/is,
	);
	const tspanYMatch = svgData.match(
		/<text[^>]*id=["'](?:label|Label)["'][^>]*>.*?<tspan[^>]*y=["']([^"']+)["']/is,
	);

	if (!tspanXMatch || !tspanYMatch) {
		// No tspan coordinates found - try x/y on the text element itself
		const textXMatch = svgData.match(
			/<text[^>]*id=["'](?:label|Label)["'][^>]*x=["']([^"']+)["']/i,
		);
		const textYMatch = svgData.match(
			/<text[^>]*id=["'](?:label|Label)["'][^>]*y=["']([^"']+)["']/i,
		);

		if (!textXMatch || !textYMatch) {
			return null;
		}

		return {
			x: Number.parseFloat(textXMatch[1]),
			y: Number.parseFloat(textYMatch[1]),
			fontSize,
			textAnchor,
			dominantBaseline,
		};
	}

	return {
		x: Number.parseFloat(tspanXMatch[1]),
		y: Number.parseFloat(tspanYMatch[1]),
		fontSize,
		textAnchor,
		dominantBaseline,
	};
}

// ── Rasterizer prep ─────────────────────────────────────────────────────

/**
 * Add `xmlns="http://www.w3.org/2000/svg"` when the markup lacks it.
 *
 * Required by every rasterization path: an SVG without the namespace fails
 * to load as an `<img>` source (admin) and won't parse into an `SkSVG`
 * (mobile). Templates authored in some editors omit it.
 */
export function ensureSvgXmlns(svg: string): string {
	if (svg.includes("xmlns")) return svg;
	return svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
}

/**
 * Prepare a space-visual (desk/office/spot) template for its BASE texture.
 *
 * Strips the elements the renderer draws itself so they can't double up:
 * the portrait circle (and the legacy portrait rect) and the label text.
 * `baseVisual` is deliberately KEPT — its gradient shows through when no
 * group color is assigned.
 */
export function prepareSpaceVisualSvg(svg: string): string {
	let processed = svg;

	// Strip portrait circle — the renderer draws it (PIXI.Graphics)
	processed = processed.replace(/<circle[^>]*id=["'](?:portrait|Portrait)["'][^>]*\/>/gi, "");
	// Also strip a portrait circle written without the self-closing slash
	processed = processed.replace(/<circle[^>]*id=["'](?:portrait|Portrait)["'][^>]*>/gi, "");

	// Strip portrait rect (legacy templates)
	processed = processed.replace(/<rect[^>]*id=["'](?:portrait|Portrait)["'][^>]*\/>/gi, "");

	// Strip label text — labels are rendered separately for real font support
	processed = stripLabelFromSvg(processed);

	return processed;
}

// ── Theming ─────────────────────────────────────────────────────────────

/**
 * SVG theme substitution — the ONLY mechanism that can recolor template
 * art. The art is authored on a grey base with ROLE CLASSES, and recoloring
 * rewrites the presentation attribute (`fill=` / `stroke=`) on every element
 * that carries a role class. Attributes, not a `<style>` block: the same
 * string is rasterized for the map (Blob → `<img>` → canvas → `PIXI.Texture`)
 * and inlined in the DOM for palette thumbnails, and an inlined `<style>`
 * would need per-instance id scoping or five swatches collide on one
 * `.themeable` rule.
 *
 * An attribute lives on its element, so it can't leak across swatches and
 * needs no scoping. Cascade matches the CSS it replaced: a `<g class="…">`
 * gets the attribute and its bare children inherit it.
 *
 * Contract (see core-domain constants/object-themes.ts):
 * - Objects are authored on the grey base with role classes; themes
 *   override three: .themeable and .themeable-2 (fill) and
 *   .themeable-2-stroke (an outline drawn as a stroke, secondary colour).
 * - .neutral and .accent-* are NEVER touched — neutrals keep their
 *   authored multi-tone greys, accents are hue-locked.
 * - Icons are single-tone: `.tint` (filled shapes) + `.tint-stroke`
 *   (stroked lines), both set to the user's chosen color. Two classes
 *   because setting `stroke` on every tinted shape would ADD a default 1px
 *   stroke to fill-only shapes.
 * - Same rule for objects: `fill` roles never gain a stroke, and the
 *   stroke role never gains a fill.
 */

/** Any opening tag that carries a class attribute: name, attributes, class list, self-close slash. */
const CLASSED_TAG = /<([a-zA-Z][\w:-]*)((?:\s[^>]*?)?\sclass="([^"]*)"[^>]*?)(\/?)>/g;

interface RoleAttribute {
	role: string;
	attr: "fill" | "stroke";
	value: string;
}

/** Replace an attribute on a tag's attribute string, or append it when absent. */
function setAttribute(attrs: string, name: "fill" | "stroke", value: string): string {
	// `(^|\s)` + exact name keeps `fill-opacity` / `stroke-width` untouched.
	const existing = new RegExp(`(^|\\s)${name}="[^"]*"`);
	return existing.test(attrs)
		? attrs.replace(existing, `$1${name}="${value}"`)
		: `${attrs} ${name}="${value}"`;
}

/** Set each role's attribute on every element whose class list contains that role. */
function recolorRoles(svg: string, roles: readonly RoleAttribute[]): string {
	return svg.replace(CLASSED_TAG, (tag, name: string, attrs: string, classList: string, slash) => {
		const classes = new Set(classList.split(/\s+/));
		let next = attrs;
		for (const role of roles) {
			if (classes.has(role.role)) next = setAttribute(next, role.attr, role.value);
		}
		return next === attrs ? tag : `<${name}${next}${slash}>`;
	});
}

/** Recolor an object template's themeable roles. Grey = authored base, no-op. */
export function applyObjectTheme(svg: string, themeId: ObjectThemeId | undefined): string {
	if (!themeId || themeId === "grey") return svg;
	const theme = getObjectTheme(themeId);
	return recolorRoles(svg, [
		{ role: "themeable", attr: "fill", value: theme.primary },
		{ role: "themeable-2", attr: "fill", value: theme.secondary },
		{ role: "themeable-2-stroke", attr: "stroke", value: theme.secondary },
	]);
}

/** Tint an icon template to a flat user-chosen color. */
export function applyIconTint(svg: string, colorHex: string | undefined): string {
	if (!colorHex) return svg;
	return recolorRoles(svg, [
		{ role: "tint", attr: "fill", value: colorHex },
		{ role: "tint-stroke", attr: "stroke", value: colorHex },
	]);
}
