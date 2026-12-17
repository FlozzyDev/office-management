/**
 * Shared canvas text-label builder — THE one way a text label looks and
 * hit-tests on the map. Used by space desk labels, freestanding floor
 * labels, and icon name labels so they are visually and behaviorally one
 * thing (differing only in attachment + persistence, owned by callers).
 *
 * Owns: background pill + hover ring + selection ring + oversampled
 * multi-line text + hitArea. Canonical child names: "labelBackground",
 * "labelHoverRing", "labelSelectionRing".
 *
 * Does NOT own: container position/rotation (counter-rotation math differs
 * per caller), interaction handlers, or pulse registration (label rings are
 * deliberately never pulse-registered — registering them would make every
 * label breathe).
 *
 * The handle is stashed on the container as `_textLabel` so render-update
 * paths on cached containers can drive it without prop drilling.
 */

import { LABEL_FONT_FAMILY, LABEL_FONT_WEIGHT, LABEL_LETTER_SPACING } from "@app/map-core";
import * as PIXI from "pixi.js";

/** Text oversample factor — render at 4× then scale to 0.25 for crisp text
 *  at any zoom (the long-standing space/section label trick). */
export const TEXT_OVERSAMPLE = 4;

const RING_COLOR = 0x5c9069; // pop-500 sage
const PILL_COLOR = 0xe8e5dd; // gray-100 (warm light) — see _tokens.css
const DEFAULT_TEXT_COLOR = 0x4a4843;

export interface TextLabelStyle {
	/** One entry per rendered line (>= 1). */
	lines: string[];
	/** Logical font size in world px (oversampling applied internally). */
	fontSize: number;
	/** Text fill. Default warm dark gray. */
	color?: number | string;
	/** Horizontal anchor of the text block. Default "middle". */
	textAnchor?: "start" | "middle" | "end";
	/** Light outline behind the glyphs so the text reads over the floor. */
	halo?: { color: number; alpha: number; width: number };
	/** Draw the pill behind the text. */
	hasBackground?: boolean;
	/** Pill fill color (default: the historical warm gray 0xe8e5dd). Accepts
	 *  a PIXI number or a "#RRGGBB" hex string (preset palette). */
	backgroundColor?: number | string;
	/** Max text width in world px — lines longer than this are greedily
	 *  word-wrapped (applies AFTER explicit newline splits). */
	wrapWidth?: number;
	/** Ring/pill padding overrides. Defaults are font-scaled
	 *  (max(fontSize*0.5,3) / max(fontSize*0.3,2)) — the space-label formula.
	 *  Freestanding labels pass fixed 6/4 to preserve their existing pill. */
	paddingX?: number;
	paddingY?: number;
	/**
	 * How ring/hit bounds are computed:
	 * - "estimate": char-count × fontSize × 0.6 heuristic — pixel-parity with
	 *   the historical space-label renderer (do not "improve" casually).
	 * - "measure": from the measured PIXI.Text bounds (freestanding/icon).
	 */
	boundsMode: "measure" | "estimate";
}

export interface TextLabelHandle {
	container: PIXI.Container;
	/** Ring footprint in container-local coords — identical to the hitArea. */
	bounds: PIXI.Rectangle;
	/** Replace text/style: re-lays lines, redraws pill + rings, updates hitArea. */
	setText(style: TextLabelStyle): void;
	setHover(hovered: boolean): void;
	setSelected(selected: boolean): void;
	/** Toggle the pill; optionally recolor it in place (preset hex/number). */
	setBackground(visible: boolean, color?: number | string): void;
}

type LabeledContainer = PIXI.Container & { _textLabel?: TextLabelHandle };

function resolveColor(color: number | string | undefined, fallback: number): number {
	if (color === undefined) return fallback;
	if (typeof color === "number") return color;
	const parsed = Number.parseInt(color.replace("#", ""), 16);
	return Number.isNaN(parsed) ? fallback : parsed;
}

/**
 * Greedy word-wrap using the same char-width heuristic the space-label ring
 * estimate uses (fontSize * 0.6/char). Words longer than the width stay on
 * their own line rather than being broken mid-word.
 */
function wrapLines(lines: string[], fontSize: number, wrapWidth: number): string[] {
	const maxChars = Math.max(2, Math.floor(wrapWidth / (fontSize * 0.6)));
	const wrapped: string[] = [];
	for (const line of lines) {
		if (line.length <= maxChars) {
			wrapped.push(line);
			continue;
		}
		let current = "";
		for (const word of line.split(" ")) {
			if (!current) {
				current = word;
			} else if (`${current} ${word}`.length <= maxChars) {
				current = `${current} ${word}`;
			} else {
				wrapped.push(current);
				current = word;
			}
		}
		if (current) wrapped.push(current);
	}
	return wrapped.length > 0 ? wrapped : [""];
}

/** Retrieve the handle stashed on a container built by buildTextLabel. */
export function getTextLabelHandle(container: PIXI.Container): TextLabelHandle | undefined {
	return (container as LabeledContainer)._textLabel;
}

export function buildTextLabel(style: TextLabelStyle): TextLabelHandle {
	const container = new PIXI.Container() as LabeledContainer;
	container.label = "labelContainer";

	const background = new PIXI.Graphics();
	background.label = "labelBackground";
	background.eventMode = "none";
	container.addChild(background);

	const hoverRing = new PIXI.Graphics();
	hoverRing.label = "labelHoverRing";
	hoverRing.eventMode = "none";
	hoverRing.visible = false;
	container.addChild(hoverRing);

	const selectionRing = new PIXI.Graphics();
	selectionRing.label = "labelSelectionRing";
	selectionRing.eventMode = "none";
	selectionRing.visible = false;
	container.addChild(selectionRing);

	const state = {
		hovered: false,
		selected: false,
		hasBackground: style.hasBackground ?? false,
		bounds: new PIXI.Rectangle(0, 0, 0, 0),
	};

	const texts: PIXI.Text[] = [];

	function layout(next: TextLabelStyle): void {
		state.hasBackground = next.hasBackground ?? false;

		// Rebuild text children (cheap at label scale; keeps line count changes simple)
		for (const t of texts) {
			container.removeChild(t);
			t.destroy();
		}
		texts.length = 0;

		const lines = next.wrapWidth
			? wrapLines(next.lines, next.fontSize, next.wrapWidth)
			: next.lines;

		const anchor = next.textAnchor ?? "middle";
		const anchorX = anchor === "middle" ? 0.5 : anchor === "end" ? 1 : 0;
		const lineHeight = next.fontSize * 1.2;
		const totalHeight = lines.length * lineHeight;
		const startY = -(totalHeight / 2) + lineHeight / 2;

		for (let i = 0; i < lines.length; i++) {
			const lineText = new PIXI.Text({
				text: lines[i],
				style: {
					fontFamily: LABEL_FONT_FAMILY,
					fontSize: next.fontSize * TEXT_OVERSAMPLE,
					fill: next.color ?? DEFAULT_TEXT_COLOR,
					fontWeight: LABEL_FONT_WEIGHT,
					align: "center",
					letterSpacing: LABEL_LETTER_SPACING,
					...(next.halo
						? {
								stroke: {
									color: next.halo.color,
									alpha: next.halo.alpha,
									width: next.halo.width * TEXT_OVERSAMPLE,
									join: "round" as const,
								},
							}
						: {}),
				},
			});
			lineText.resolution = 2;
			lineText.anchor.set(anchorX, 0.5);
			lineText.scale.set(1 / TEXT_OVERSAMPLE);
			lineText.position.y = startY + i * lineHeight;
			lineText.eventMode = "none";
			container.addChild(lineText);
			texts.push(lineText);
		}

		const widest =
			next.boundsMode === "measure"
				? Math.max(0, ...texts.map((t) => t.width))
				: Math.max(0, ...lines.map((line) => line.length * next.fontSize * 0.6));

		const padX = next.paddingX ?? Math.max(next.fontSize * 0.5, 3);
		const padY = next.paddingY ?? Math.max(next.fontSize * 0.3, 2);
		const ringX = -widest * anchorX - padX;
		const ringY = -totalHeight / 2 - padY;
		const ringW = widest + padX * 2;
		const ringH = totalHeight + padY * 2;
		const radius = Math.max(2, ringH * 0.25);

		background.clear();
		background.roundRect(ringX, ringY, ringW, ringH, radius);
		background.fill({ color: resolveColor(next.backgroundColor, PILL_COLOR) });
		background.visible = state.hasBackground;

		hoverRing.clear();
		hoverRing.roundRect(ringX, ringY, ringW, ringH, radius);
		hoverRing.stroke({ color: RING_COLOR, width: 1, alpha: 0.6 });
		hoverRing.visible = state.hovered && !state.selected;

		selectionRing.clear();
		selectionRing.roundRect(ringX, ringY, ringW, ringH, radius);
		selectionRing.stroke({ color: RING_COLOR, width: 2 });
		selectionRing.visible = state.selected;

		state.bounds = new PIXI.Rectangle(ringX, ringY, ringW, ringH);
		container.hitArea = state.bounds;
	}

	const handle: TextLabelHandle = {
		container,
		get bounds() {
			return state.bounds;
		},
		setText(next) {
			layout(next);
		},
		setHover(hovered) {
			state.hovered = hovered;
			hoverRing.visible = hovered && !state.selected;
		},
		setSelected(selected) {
			state.selected = selected;
			selectionRing.visible = selected;
			if (selected) hoverRing.visible = false;
		},
		setBackground(visible, color) {
			state.hasBackground = visible;
			if (color !== undefined && state.bounds.width > 0) {
				const radius = Math.max(2, state.bounds.height * 0.25);
				background.clear();
				background.roundRect(
					state.bounds.x,
					state.bounds.y,
					state.bounds.width,
					state.bounds.height,
					radius,
				);
				background.fill({ color: resolveColor(color, PILL_COLOR) });
			}
			background.visible = visible;
		},
	};

	layout(style);
	container._textLabel = handle;
	return handle;
}
