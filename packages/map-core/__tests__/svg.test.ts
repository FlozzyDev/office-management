/**
 * SVG string-surgery tests — pure regex transforms, no DOM.
 */

import { describe, expect, it } from "vitest";
import {
	applyIconTint,
	applyObjectTheme,
	ensureSvgXmlns,
	extractLabelInfo,
	getSvgNativeSize,
	prepareSpaceVisualSvg,
	stripLabelFromSvg,
} from "../svg";

describe("getSvgNativeSize", () => {
	it("prefers the viewBox", () => {
		expect(getSvgNativeSize('<svg viewBox="0 0 96 80" width="10" height="10"/>')).toEqual({
			width: 96,
			height: 80,
		});
	});

	it("accepts comma-separated viewBox values", () => {
		expect(getSvgNativeSize('<svg viewBox="0,0,64,128"/>')).toEqual({ width: 64, height: 128 });
	});

	it("falls back to width/height attributes", () => {
		expect(getSvgNativeSize('<svg width="32" height="48.5"/>')).toEqual({
			width: 32,
			height: 48.5,
		});
	});

	it("returns null when neither is present", () => {
		expect(getSvgNativeSize("<svg><rect/></svg>")).toBeNull();
	});
});

describe("stripLabelFromSvg", () => {
	it("removes the label text element, including multi-line markup", () => {
		const svg = `<svg><rect id="baseVisual"/><text id="label" font-size="10">\n<tspan x="48" y="62">D-001</tspan>\n</text></svg>`;
		const out = stripLabelFromSvg(svg);
		expect(out).not.toContain("D-001");
		expect(out).toContain('id="baseVisual"');
	});

	it("leaves an SVG without a label untouched", () => {
		const svg = '<svg><text id="other">keep</text></svg>';
		expect(stripLabelFromSvg(svg)).toBe(svg);
	});
});

describe("extractLabelInfo", () => {
	it("returns null when there is no label element", () => {
		expect(extractLabelInfo("<svg><rect/></svg>")).toBeNull();
	});

	it("reads coordinates from the tspan and styling from the text element", () => {
		const svg = `<svg><text id="label" font-size="10" text-anchor="middle" dominant-baseline="central"><tspan x="48" y="62">D-001</tspan></text></svg>`;
		expect(extractLabelInfo(svg)).toEqual({
			x: 48,
			y: 62,
			fontSize: 10,
			textAnchor: "middle",
			dominantBaseline: "central",
		});
	});

	it("falls back to x/y on the text element and to SVG defaults", () => {
		const svg = '<svg><text id="label" x="4" y="9">D-002</text></svg>';
		expect(extractLabelInfo(svg)).toEqual({
			x: 4,
			y: 9,
			fontSize: 12,
			textAnchor: "start",
			dominantBaseline: "auto",
		});
	});

	it("rejects invalid anchor/baseline values", () => {
		const svg = `<svg><text id="label" text-anchor="bogus" dominant-baseline="nope" x="1" y="2">x</text></svg>`;
		const info = extractLabelInfo(svg);
		expect(info?.textAnchor).toBe("start");
		expect(info?.dominantBaseline).toBe("auto");
	});
});

describe("ensureSvgXmlns", () => {
	it("injects the namespace when missing", () => {
		expect(ensureSvgXmlns('<svg viewBox="0 0 1 1"/>')).toBe(
			'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>',
		);
	});

	it("is a no-op when the namespace is already present", () => {
		const svg = '<svg xmlns="http://www.w3.org/2000/svg"/>';
		expect(ensureSvgXmlns(svg)).toBe(svg);
	});
});

describe("prepareSpaceVisualSvg", () => {
	it("strips the portrait circle, self-closing or not", () => {
		const selfClosing = '<svg><circle id="portrait" r="21"/><rect id="baseVisual"/></svg>';
		const open = '<svg><circle id="Portrait" r="21"><rect id="baseVisual"/></svg>';
		expect(prepareSpaceVisualSvg(selfClosing)).not.toContain("portrait");
		expect(prepareSpaceVisualSvg(open)).not.toContain("Portrait");
	});

	it("strips the legacy portrait rect", () => {
		expect(prepareSpaceVisualSvg('<svg><rect id="portrait" width="42"/></svg>')).not.toContain(
			"portrait",
		);
	});

	it("strips the label but KEEPS baseVisual", () => {
		const svg = `<svg><rect id="baseVisual"/><circle id="portrait" r="21"/><text id="label"><tspan x="1" y="2">D-001</tspan></text></svg>`;
		const out = prepareSpaceVisualSvg(svg);
		expect(out).toContain('id="baseVisual"');
		expect(out).not.toContain("D-001");
		expect(out).not.toContain("portrait");
	});
});

describe("applyObjectTheme", () => {
	it("is a no-op for grey and for an absent theme", () => {
		const svg = '<svg><path class="themeable"/></svg>';
		expect(applyObjectTheme(svg, "grey")).toBe(svg);
		expect(applyObjectTheme(svg, undefined)).toBe(svg);
	});

	it("rewrites the fill attribute on both themeable roles and nothing else", () => {
		const svg =
			'<svg viewBox="0 0 1 1">' +
			'<rect class="themeable" x="0" fill="#D8D2C7" fill-opacity="0.5"/>' +
			'<circle class="themeable-2" fill="#B3AC9E"/>' +
			'<rect class="neutral" fill="#8A8578"/>' +
			'<rect class="accent-foliage" fill="#5C9069"/>' +
			"</svg>";
		const out = applyObjectTheme(svg, "oak");
		expect(out).not.toContain("#D8D2C7");
		expect(out).not.toContain("#B3AC9E");
		expect(out).toMatch(
			/<rect class="themeable" x="0" fill="#[0-9A-Fa-f]{6}" fill-opacity="0.5"\/>/,
		);
		expect(out).toMatch(/<circle class="themeable-2" fill="#[0-9A-Fa-f]{6}"\/>/);
		// Neutrals and accents are hue-locked.
		expect(out).toContain('<rect class="neutral" fill="#8A8578"/>');
		expect(out).toContain('<rect class="accent-foliage" fill="#5C9069"/>');
		// No stylesheet, no root id: recolouring is done with attributes only.
		expect(out).not.toContain("<style");
		expect(out).not.toContain('id="thm-');
	});

	it("sets the stroke of a themeable-2-stroke outline to the secondary colour", () => {
		const svg =
			'<svg><rect class="themeable themeable-2-stroke" fill="#D8D2C7" stroke="#B3AC9E" stroke-width="1.5"/>' +
			'<path class="themeable-2-stroke" fill="none" stroke="#B3AC9E"/></svg>';
		const out = applyObjectTheme(svg, "oak");
		expect(out).toContain(
			'<rect class="themeable themeable-2-stroke" fill="#C9AB82" stroke="#B08E62" stroke-width="1.5"/>',
		);
		expect(out).toContain('<path class="themeable-2-stroke" fill="none" stroke="#B08E62"/>');
	});

	it("adds a fill when the role element has none, and is idempotent", () => {
		const once = applyObjectTheme('<svg><path class="themeable" d="M0 0"/></svg>', "oak");
		expect(once).toMatch(/<path class="themeable" d="M0 0" fill="#[0-9A-Fa-f]{6}"\/>/);
		expect(applyObjectTheme(once, "oak")).toBe(once);
	});

	it("gives different finishes different fills on the same art", () => {
		const svg = '<svg><rect class="themeable" fill="#D8D2C7"/></svg>';
		expect(applyObjectTheme(svg, "oak")).not.toBe(applyObjectTheme(svg, "walnut"));
	});
});

describe("applyIconTint", () => {
	it("is a no-op without a color", () => {
		const svg = '<svg><path class="tint"/></svg>';
		expect(applyIconTint(svg, undefined)).toBe(svg);
	});

	it("sets fill on .tint and stroke on .tint-stroke, keeping stroke-width", () => {
		const svg =
			'<svg><rect class="tint" fill="#8A8578"/>' +
			'<g class="tint-stroke" stroke="#8A8578" stroke-width="2" fill="none"><path d="m1 1"/></g></svg>';
		const out = applyIconTint(svg, "#5C9069");
		expect(out).toContain('<rect class="tint" fill="#5C9069"/>');
		// The group carries the stroke; its bare child inherits it (same cascade as the old CSS).
		expect(out).toContain(
			'<g class="tint-stroke" stroke="#5C9069" stroke-width="2" fill="none"><path d="m1 1"/></g>',
		);
	});

	it("applies both roles to an element that lists both classes", () => {
		const out = applyIconTint(
			'<svg><path class="tint tint-stroke" fill="#8A8578" stroke="#8A8578"/></svg>',
			"#5C9069",
		);
		expect(out).toContain('<path class="tint tint-stroke" fill="#5C9069" stroke="#5C9069"/>');
	});

	it("leaves the untinted background frame alone", () => {
		const svg =
			'<svg><rect class="icon-bg" fill="#FFFFFF" stroke="#E5E0D5"/><path class="tint" fill="#8A8578"/></svg>';
		expect(applyIconTint(svg, "#5C9069")).toContain(
			'<rect class="icon-bg" fill="#FFFFFF" stroke="#E5E0D5"/>',
		);
	});
});
