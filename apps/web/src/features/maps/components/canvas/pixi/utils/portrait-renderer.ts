/**
 * Portrait Renderer Utility
 * Handles rendering avatars, status indicators, and availability rings
 * for space visual portraits.
 *
 * All visual decisions are driven by PortraitStateConfig from portrait-states.ts.
 * To change visuals, edit the config — not this file.
 *
 * SIZE INVARIANT: every workspace variant's portrait MUST render at exactly
 * 42 px diameter. The radius passed into this renderer is derived from the
 * template SVG's `<circle id="portrait" r="…">` × the variant's footprint /
 * baseRect ratio (see desk-layouts.ts). Do NOT special-case sizes here —
 * fix the SVG so the formula in desk-layouts.ts yields 42 px.
 */

import {
	DESK_PORTRAIT_STATES,
	LABEL_FONT_FAMILY,
	type PortraitGlyph,
	type PortraitStateConfig,
	resolvePortraitGlyph,
	resolvePortraitState,
} from "@app/map-core";
import type { SpacePortraitData, DeskLayout } from "@app/map-core";
import * as PIXI from "pixi.js";
import { textureFromImage } from "./image-texture";

/** Data required to render a portrait (defined in `@app/map-core`). */
export type { SpacePortraitData };

/** Stroke width for portrait ring */
const PORTRAIT_STROKE_WIDTH = 4;

/** Inset for fills to prevent bleeding over stroke (half of stroke width) */
const FILL_INSET = PORTRAIT_STROKE_WIDTH / 2;

/**
 * Render a dashed circle stroke using arc segments.
 * PIXI.Graphics v8 has no native dash, so we draw arc segments.
 */
function renderDashedCircleStroke(
	container: PIXI.Container,
	cx: number,
	cy: number,
	radius: number,
	config: PortraitStateConfig["stroke"],
): PIXI.Graphics {
	const ring = new PIXI.Graphics();
	const count = config.dashCount ?? 12;
	const dashAngle = (Math.PI * 2) / (count * 2);

	for (let i = 0; i < count; i++) {
		const start = i * dashAngle * 2;
		const end = start + dashAngle;
		ring.moveTo(cx + radius * Math.cos(start), cy + radius * Math.sin(start));
		ring.arc(cx, cy, radius, start, end);
		ring.stroke({ color: config.color, width: config.width });
	}

	ring.label = "portraitRing";
	container.addChild(ring);
	return ring;
}

/**
 * Render a solid circle stroke.
 */
function renderSolidCircleStroke(
	container: PIXI.Container,
	cx: number,
	cy: number,
	radius: number,
	config: PortraitStateConfig["stroke"],
): PIXI.Graphics {
	const ring = new PIXI.Graphics();
	ring.circle(cx, cy, radius);
	ring.stroke({ color: config.color, width: config.width });
	ring.label = "portraitRing";
	container.addChild(ring);
	return ring;
}

/**
 * Render the portrait stroke (solid or dashed circle)
 */
function renderPortraitStroke(
	container: PIXI.Container,
	cx: number,
	cy: number,
	radius: number,
	config: PortraitStateConfig,
): PIXI.Graphics {
	if (config.stroke.dashed) {
		return renderDashedCircleStroke(container, cx, cy, radius, config.stroke);
	}
	return renderSolidCircleStroke(container, cx, cy, radius, config.stroke);
}

/**
 * Render a user avatar into the portrait area (circle)
 * Renders a solid placeholder immediately, then loads avatar asynchronously.
 * Avatar is counter-rotated to stay upright when desk is rotated.
 *
 * Exported for reuse by the section-occupancy renderer (meeting-room
 * attendee rows) — same placeholder-then-async pipeline, same masking.
 */
export function renderUserAvatar(
	container: PIXI.Container,
	cx: number,
	cy: number,
	radius: number,
	avatarUrl: string,
	alpha: number,
	counterRotation: number,
	showPlaceholder: boolean,
): void {
	const fillRadius = radius - FILL_INSET;

	// Render solid placeholder fill (100% opacity, white)
	if (showPlaceholder) {
		const placeholder = new PIXI.Graphics();
		placeholder.circle(cx, cy, fillRadius);
		placeholder.fill({ color: 0xffffff });
		placeholder.label = "portraitPlaceholder";
		container.addChild(placeholder);
	}

	// Load avatar asynchronously. Each call bumps the container's load
	// generation so a rebuild that starts while an earlier load is in flight
	// (booking → refetch → avatar/status churn) can't land a stale image on
	// top of the new portrait.
	const generation = (avatarGenerations.get(container) ?? 0) + 1;
	avatarGenerations.set(container, generation);
	loadAvatarAsync(container, cx, cy, fillRadius, avatarUrl, alpha, counterRotation, generation);
}

/** Latest avatar-load generation per portrait container (weak: dies with the container). */
const avatarGenerations = new WeakMap<PIXI.Container, number>();

/**
 * Load an image element and wait for its bitmap to be fully decoded.
 *
 * Uses img.decode() to ensure the bitmap is fully rasterized before handing
 * to WebGL — without this, SVG/data-URI sources can land in texImage2D with
 * zero natural dimensions and trigger "bad image data".
 */
function loadDecodedImage(src: string, crossOrigin: boolean): Promise<HTMLImageElement> {
	return new Promise((resolve, reject) => {
		const img = new Image();
		// `crossOrigin` on data: URIs taints the image in some browsers — only
		// set it for cross-origin HTTP(S) sources.
		if (crossOrigin) {
			img.crossOrigin = "anonymous";
		}

		img.onerror = (err) => {
			reject(new Error(`Failed to load image: ${err}`));
		};

		img.onload = async () => {
			try {
				await img.decode();
				if (!img.naturalWidth || !img.naturalHeight) {
					reject(new Error(`Image has zero dimensions: ${src}`));
					return;
				}
				resolve(img);
			} catch (err) {
				reject(err);
			}
		};

		img.src = src;
	});
}

/**
 * Load avatar image manually and create texture.
 * PIXI.Assets.load doesn't work well with external SVG URLs.
 *
 * WebGL needs a CORS-clean bitmap, so http(s) sources load with
 * `crossOrigin="anonymous"`. That request can still fail when the browser
 * cache already holds a copy of the same URL fetched WITHOUT an Origin
 * header (an avatar `<img>` in the nav or profile rendered first): R2 omits
 * `Access-Control-Allow-Origin` and `Vary: Origin` on such responses, Chrome
 * reuses the cached copy for the CORS request, and the load is blocked
 * ("No 'Access-Control-Allow-Origin' header" — the prod white-circle bug,
 * 2026-10-02). On that failure we refetch once past the cache; the fresh
 * CORS response replaces the poisoned cache entry and the texture is built
 * from the blob. Avatar `<img>`s also load in CORS mode (`UserAvatar` etc.)
 * so the cache is usually clean to begin with.
 */
async function loadImageAsTexture(url: string): Promise<PIXI.Texture> {
	const isHttp = /^https?:/i.test(url);
	try {
		return await textureFromImage(await loadDecodedImage(url, isHttp));
	} catch (err) {
		if (!isHttp) throw err;
	}

	const res = await fetch(url, { mode: "cors", cache: "reload" });
	if (!res.ok) {
		throw new Error(`Failed to refetch image (${res.status}): ${url}`);
	}
	const objectUrl = URL.createObjectURL(await res.blob());
	try {
		return await textureFromImage(await loadDecodedImage(objectUrl, false));
	} finally {
		// The bitmap is decoded; the element no longer needs the URL.
		URL.revokeObjectURL(objectUrl);
	}
}

/**
 * Load avatar texture asynchronously and layer on top of placeholder.
 * Avatar is counter-rotated to stay upright when desk is rotated.
 */
async function loadAvatarAsync(
	container: PIXI.Container,
	cx: number,
	cy: number,
	radius: number,
	avatarUrl: string,
	alpha: number,
	counterRotation: number,
	generation: number,
): Promise<void> {
	try {
		const texture = await loadImageAsTexture(avatarUrl);

		// Drop the result if the container was destroyed or a newer portrait
		// render has started since this load began.
		if (!container.parent || avatarGenerations.get(container) !== generation) {
			return;
		}

		// Create a container to hold the avatar and rotate it around the center
		const avatarContainer = new PIXI.Container();
		avatarContainer.position.set(cx, cy);
		avatarContainer.rotation = (counterRotation * Math.PI) / 180;
		avatarContainer.label = "avatarContainer";

		const avatar = new PIXI.Sprite(texture);
		avatar.anchor.set(0.5, 0.5);
		avatar.position.set(0, 0);
		avatar.width = radius * 2;
		avatar.height = radius * 2;
		avatar.alpha = alpha;
		avatar.label = "portraitAvatar";

		avatarContainer.addChild(avatar);

		// Create circle mask (in parent container coords, not rotated)
		const mask = new PIXI.Graphics();
		mask.circle(cx, cy, radius);
		mask.fill({ color: 0xffffff });
		avatarContainer.mask = mask;

		// Layer avatar on top of placeholder
		container.addChild(mask);
		container.addChild(avatarContainer);
	} catch (error) {
		// Keep placeholder on error - it's already showing
		console.warn("[Portrait] Failed to load avatar:", avatarUrl, error);
	}
}

/**
 * Render a group icon for meeting rooms / multiple users.
 * Shows silhouettes of multiple people.
 * Icon is counter-rotated to stay upright when desk is rotated.
 */
function renderGroupIcon(
	container: PIXI.Container,
	cx: number,
	cy: number,
	radius: number,
	counterRotation: number,
): PIXI.Container {
	const fillRadius = radius - FILL_INSET;

	// Background circle (not rotated)
	const background = new PIXI.Graphics();
	background.circle(cx, cy, fillRadius);
	background.fill({ color: 0x8a8680 }); // warm gray-500
	background.label = "groupIconBackground";
	container.addChild(background);

	// Create a container for the icon graphics that will be rotated
	const iconContainer = new PIXI.Container();
	iconContainer.position.set(cx, cy);
	iconContainer.rotation = (counterRotation * Math.PI) / 180;
	iconContainer.label = "portraitGroupIcon";

	// Scale factor based on portrait size (36 is the typical size)
	const scale = fillRadius / 18;

	// Draw icon graphics centered at (0, 0) within the container
	const icon = new PIXI.Graphics();

	// Front person (larger, centered)
	icon.circle(0, -4 * scale, 6 * scale);
	icon.fill({ color: 0xffffff });
	icon.roundRect(-7 * scale, 2 * scale, 14 * scale, 10 * scale, 2 * scale);
	icon.fill({ color: 0xffffff });

	// Back left person (smaller, offset)
	icon.circle(-10 * scale, -6 * scale, 4 * scale);
	icon.fill({ color: 0xd6d3cc });

	// Back right person (smaller, offset)
	icon.circle(10 * scale, -6 * scale, 4 * scale);
	icon.fill({ color: 0xd6d3cc });

	iconContainer.addChild(icon);

	// Mask the rotated icon to the circle
	const mask = new PIXI.Graphics();
	mask.circle(cx, cy, fillRadius);
	mask.fill({ color: 0xffffff });
	iconContainer.mask = mask;

	container.addChild(mask);
	container.addChild(iconContainer);

	return iconContainer;
}

/**
 * Render the portrait fill based on config type
 */
function renderPortraitFill(
	container: PIXI.Container,
	cx: number,
	cy: number,
	radius: number,
	config: PortraitStateConfig,
	data: SpacePortraitData,
	counterRotation: number,
): void {
	switch (config.fill.type) {
		case "solid": {
			const fillRadius = radius - FILL_INSET;
			const fill = new PIXI.Graphics();
			fill.circle(cx, cy, fillRadius);
			fill.fill({
				color: config.fill.color ?? 0xffffff,
				alpha: config.fill.opacity ?? 1,
			});
			fill.label = "portraitFill";
			container.addChild(fill);
			break;
		}
		case "avatar": {
			const avatarConfig = config.avatar;
			if (!avatarConfig) break;

			// Determine avatar URL based on source
			const avatarUrl =
				avatarConfig.source === "reservation" ? data.reservedUserAvatarUrl : data.ownerAvatarUrl;

			const isGroup = data.reservationType === "meeting" || data.reservationType === "multiple";
			if (isGroup && avatarConfig.source === "reservation") {
				renderGroupIcon(container, cx, cy, radius, counterRotation);
			} else if (avatarUrl) {
				renderUserAvatar(
					container,
					cx,
					cy,
					radius,
					avatarUrl,
					avatarConfig.opacity,
					counterRotation,
					avatarConfig.showPlaceholder,
				);
			} else if (avatarConfig.showPlaceholder) {
				// No avatar URL but show placeholder
				const fillRadius = radius - FILL_INSET;
				const placeholder = new PIXI.Graphics();
				placeholder.circle(cx, cy, fillRadius);
				placeholder.fill({ color: 0xffffff });
				placeholder.label = "portraitPlaceholder";
				container.addChild(placeholder);
			}
			break;
		}
		case "none":
			// No fill
			break;
	}
}

/**
 * Render the complete portrait (stroke ring + fill) using state-driven config.
 *
 * @param container - Parent container to add portrait elements to
 * @param layout - Template layout with portrait position info
 * @param data - Portrait data (owner, reservation, status)
 * @param offsetX - X offset from template center (for centered anchor, in svg coords)
 * @param offsetY - Y offset from template center (for centered anchor, in svg coords)
 * @param counterRotation - Counter-rotation in degrees to keep avatars upright (default 0)
 * @param dimensionScale - Multiplier mapping svg-coord dimensions → canvas pixels. The
 *   portrait container is a sibling of the (scaled) SVG content; this scale brings the
 *   layout's svg-unit dimensions into the canvas's pixel space so portraits stay a
 *   consistent physical size across variant templates with different SVG dimensions.
 */
export function renderPortrait(
	container: PIXI.Container,
	// Only `.portrait` is read — Pick lets non-desk callers (section occupancy)
	// synthesize a minimal layout without fabricating baseRect/label geometry.
	layout: Pick<DeskLayout, "portrait">,
	data: SpacePortraitData,
	offsetX: number,
	offsetY: number,
	counterRotation = 0,
	dimensionScale = 1,
): void {
	const { x, y, width, height, rx } = layout.portrait;

	// All layout coords (x, y, width, height, rx) and the caller's offsetX/Y are
	// in the template's svg coord space. `dimensionScale` (= footprintW / baseRect.width)
	// maps svg coords to final canvas pixels, so the portrait stays a consistent
	// physical size regardless of the variant's intrinsic SVG dimensions.
	const cx = (x + width / 2 + offsetX) * dimensionScale;
	const cy = (y + height / 2 + offsetY) * dimensionScale;
	const radius = rx * dimensionScale;

	// Resolve state from data
	const state = resolvePortraitState(data);
	const config = DESK_PORTRAIT_STATES[state];

	// Early return if portrait not visible
	if (!config.visible) {
		return;
	}

	// 1. Render fill first (behind stroke)
	renderPortraitFill(container, cx, cy, radius, config, data, counterRotation);

	// 2. Render stroke ring on top
	renderPortraitStroke(container, cx, cy, radius, config);

	// 3. Centered glyph: the available-seat "+", or a multi resource's open slots
	(container as PortraitHost)._glyphRotation = counterRotation;
	const glyph = resolvePortraitGlyph(data, state);
	if (glyph) {
		renderPortraitGlyph(container, cx, cy, radius, glyph, counterRotation);
	}
}

/** A portrait container remembers the turn that keeps its count upright. */
export type PortraitHost = PIXI.Container & { _glyphRotation?: number };

const COUNT_OVERSAMPLE = 4;

/**
 * Draw a centered glyph over the portrait fill, labeled "portraitGlyph" so
 * the status-delta path can manage it. The "+" is plain Graphics; the open
 * slot count is text, turned by `counterRotation` degrees to stay upright.
 */
export function renderPortraitGlyph(
	container: PIXI.Container,
	cx: number,
	cy: number,
	radius: number,
	glyph: PortraitGlyph,
	counterRotation = 0,
): void {
	if (glyph.shape === "count") {
		const label = String(glyph.value);
		const fontSize = radius * (label.length > 1 ? 1.05 : 1.45);
		const text = new PIXI.Text({
			text: label,
			style: {
				fontFamily: LABEL_FONT_FAMILY,
				fontSize: fontSize * COUNT_OVERSAMPLE,
				fontWeight: "800",
				fill: glyph.color,
			},
		});
		text.label = "portraitGlyph";
		text.eventMode = "none";
		text.resolution = 2;
		text.anchor.set(0.5);
		text.scale.set(1 / COUNT_OVERSAMPLE);
		text.position.set(cx, cy);
		text.rotation = (counterRotation * Math.PI) / 180;
		container.addChild(text);
		return;
	}

	const g = new PIXI.Graphics();
	g.label = "portraitGlyph";
	g.eventMode = "none";

	if (glyph.shape === "plus") {
		const armLength = radius * 0.9;
		const thickness = radius * 0.22;
		const cornerRadius = thickness / 2;
		// Horizontal bar
		g.roundRect(cx - armLength / 2, cy - thickness / 2, armLength, thickness, cornerRadius);
		// Vertical bar
		g.roundRect(cx - thickness / 2, cy - armLength / 2, thickness, armLength, cornerRadius);
		g.fill({ color: glyph.color });
	}

	container.addChild(g);
}
