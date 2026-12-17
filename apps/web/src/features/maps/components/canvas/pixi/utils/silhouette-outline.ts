/**
 * Silhouette outline textures — a rim that exactly traces an SVG texture's
 * alpha, used by the viewer-mode object hover (useObjectHover).
 *
 * Deliberately NOT the rectangular selection ring: the rectangle is the
 * "this is selectable" affordance in edit mode. The viewer hover is purely
 * an identification aid (objects can't be clicked), so it hugs the actual
 * artwork instead.
 *
 * Bake (same economics as entity-shadows): on a small offscreen 2D canvas,
 * stamp a solid-color copy of the art's silhouette at N offsets around a
 * circle (dilation), then punch the original alpha back out
 * (destination-out) — what's left is the rim. One bake per template
 * texture, cached, lazy (first hover), zero runtime filter cost.
 */

import * as PIXI from "pixi.js";

/** Matches the SVG texture oversampling in the renderers' textures.ts. */
const TEXTURE_SCALE = 4;
/** Rim thickness in world px at an object's DEFAULT (template) size. */
const OUTLINE_WORLD_PX = 2.5;
/** Longest edge (px) the outline is baked at. */
const BAKE_MAX_EDGE = 256;
/** Dilation directions — 16 stamps give a smooth rim at this thickness. */
const STAMP_DIRECTIONS = 16;
/** COZY sage — the map's highlight color. */
const OUTLINE_COLOR_CSS = "#5C9069";

export interface OutlineTexture extends PIXI.Texture {
	/** Art size inside the padded canvas, at bake scale. */
	_contentW: number;
	_contentH: number;
}

const outlineCache = new Map<PIXI.Texture, OutlineTexture>();

/**
 * Get (or bake) the sage rim texture for a base SVG texture.
 * Returns null while the base texture has no readable canvas/image source.
 */
export function getOutlineTexture(base: PIXI.Texture): OutlineTexture | null {
	if (base.destroyed) return null;
	const cached = outlineCache.get(base);
	if (cached && !cached.destroyed) return cached;

	const resource = (base.source as { resource?: CanvasImageSource })?.resource;
	if (!resource) return null;
	const srcW = (resource as { width?: number }).width ?? 0;
	const srcH = (resource as { height?: number }).height ?? 0;
	if (!srcW || !srcH) return null;

	const s = Math.min(1, BAKE_MAX_EDGE / Math.max(srcW, srcH));
	const w = Math.max(1, Math.round(srcW * s));
	const h = Math.max(1, Math.round(srcH * s));
	// Rim radius in bake px such that it renders at OUTLINE_WORLD_PX when
	// the art is at its default world size (texture px / TEXTURE_SCALE).
	// Resized objects scale the rim proportionally — it hugs regardless.
	const r = Math.max(1.5, OUTLINE_WORLD_PX * s * TEXTURE_SCALE);
	const pad = Math.ceil(r) + 2;

	// 1. Solid-color silhouette stamp of the art.
	const stamp = document.createElement("canvas");
	stamp.width = w;
	stamp.height = h;
	const sctx = stamp.getContext("2d");
	if (!sctx) return null;
	try {
		sctx.drawImage(resource, 0, 0, w, h);
	} catch {
		return null;
	}
	sctx.globalCompositeOperation = "source-in";
	sctx.fillStyle = OUTLINE_COLOR_CSS;
	sctx.fillRect(0, 0, w, h);

	// 2. Dilate: stamp around a circle, then punch the interior back out.
	const canvas = document.createElement("canvas");
	canvas.width = w + pad * 2;
	canvas.height = h + pad * 2;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;
	for (let i = 0; i < STAMP_DIRECTIONS; i++) {
		const angle = (i / STAMP_DIRECTIONS) * Math.PI * 2;
		ctx.drawImage(stamp, pad + Math.cos(angle) * r, pad + Math.sin(angle) * r);
	}
	ctx.globalCompositeOperation = "destination-out";
	ctx.drawImage(resource, pad, pad, w, h);

	const tex = PIXI.Texture.from(canvas) as OutlineTexture;
	tex._contentW = w;
	tex._contentH = h;
	outlineCache.set(base, tex);
	return tex;
}

/** Free baked outline GPU textures (app teardown). */
export function clearOutlineTextureCache(): void {
	for (const tex of outlineCache.values()) {
		if (!tex.destroyed) tex.destroy(true);
	}
	outlineCache.clear();
}
