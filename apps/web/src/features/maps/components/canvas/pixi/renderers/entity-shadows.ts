/**
 * Entity sun shadows — per-entity drop shadows (desks, objects, icons)
 * driven by the SAME sun as the wall shadows (dynamic-shadows.ts).
 *
 * Each shadow is the entity's OWN silhouette: a darkened, blurred copy of
 * its SVG texture ("shadow texture"), baked once per template on a 2D
 * canvas (blur + source-in fill — zero runtime filter cost) and cached.
 * The shadow sprite mirrors the entity's live rotation and effective
 * (resized) footprint, offset a fraction of the footprint AWAY from the
 * sun — "easy to miss, adds depth". No standing per-frame work: redraws
 * fire on the sun tick (~once a real minute, or the dev sun-slider),
 * entity data re-renders, and drag end. During rotate/resize gestures the
 * shadow tracks live via scheduleEntityShadowUpdate (RAF-debounced,
 * transform-only updates on cached sprites — no rebakes). Move-drags
 * instead HIDE the dragged entity's shadow from the first real movement
 * (canvas-interaction lift moment): a picked-up item has no ground
 * contact until dropped. The layer's visibility/alpha (live-mode gate +
 * twilight fade) is driven by useDynamicShadows alongside the wall-shadow
 * layers.
 *
 * Shadows live on a dedicated world-space layer (layers.entityShadows,
 * under objects/spaces) rather than as children of the entity containers —
 * the silhouette rotates WITH the entity, but the sun offset direction
 * must stay world-space.
 */

import * as PIXI from "pixi.js";
import type { FoundationNode } from "@app/map-core";
import { isEntityDragging } from "../drag-manager";
import { containerCache as iconContainers } from "./icons/state";
import { containerCache as objectContainers } from "./objects/state";
import { containerCache as spaceContainers } from "./spaces/state";
import { computeArcLightPos } from "./dynamic-shadows";

const SHADOW_COLOR_CSS = "#2a2419";
const BASE_ALPHA = 0.14;

/** Longest edge (px) a silhouette is baked at — it's blurry by design. */
const BAKE_MAX_EDGE = 96;
/** Blur radius (px) baked into the silhouette at bake scale. */
const BAKE_BLUR = 4;
/** Canvas padding so the blur doesn't clip (≈3× radius covers the falloff). */
const BAKE_PAD = BAKE_BLUR * 3;

interface ShadowEntity {
	id: string;
	kind: "space" | "icon" | "object";
}

interface EntityShadowInputs {
	entities: ShadowEntity[];
	foundation: FoundationNode | null;
	mapOrientation: 0 | 90 | 180 | 270;
}

let layerRef: PIXI.Container | null = null;
let inputs: EntityShadowInputs | null = null;
let sunProgress: number | null = null;

// One shadow Sprite per entity id, reused across redraws
const shadowCache = new Map<string, PIXI.Sprite>();

/** Baked silhouette texture per base texture (i.e. per template). */
interface SilhouetteTexture extends PIXI.Texture {
	/** Art size inside the padded canvas, at bake scale. */
	_contentW: number;
	_contentH: number;
}
const silhouetteCache = new Map<PIXI.Texture, SilhouetteTexture>();

export function setEntityShadowLayer(layer: PIXI.Container | null): void {
	layerRef = layer;
	if (!layer) {
		shadowCache.clear();
		// App teardown — free the baked silhouette GPU textures.
		for (const tex of silhouetteCache.values()) {
			if (!tex.destroyed) tex.destroy(true);
		}
		silhouetteCache.clear();
	}
}

/** Store the current sun progress (null = night). Called by useDynamicShadows. */
export function setEntityShadowSun(progress: number | null): void {
	sunProgress = progress;
}

/** Store the latest entity/foundation inputs. Called from the render passes. */
export function setEntityShadowInputs(next: EntityShadowInputs): void {
	inputs = next;
}

/**
 * Build the ShadowEntity list from the render-orchestration data shapes.
 * Only ids matter — shadow size/position/rotation are read live off the
 * cached containers at redraw time (exact for resized objects and for
 * composite desks whose art extends beyond the baseRect footprint).
 */
export function buildShadowEntities(
	spaceVisuals: Array<{ spaceId: string }>,
	icons: Array<{ id: string }>,
	objects: Array<{ id: string }>,
): ShadowEntity[] {
	const entities: ShadowEntity[] = [];
	for (const sv of spaceVisuals) {
		entities.push({ id: sv.spaceId, kind: "space" });
	}
	for (const icon of icons) {
		entities.push({ id: icon.id, kind: "icon" });
	}
	for (const obj of objects) {
		entities.push({ id: obj.id, kind: "object" });
	}
	return entities;
}

function lookupContainer(kind: ShadowEntity["kind"], id: string): PIXI.Container | undefined {
	switch (kind) {
		case "space":
			return spaceContainers.get(id);
		case "icon":
			return iconContainers.get(id);
		case "object":
			return objectContainers.get(id);
	}
}

/**
 * Find the entity's base art sprite. All three renderers put it inside a
 * "visualContent" child; spaces label theirs "baseDesk" (composite desks
 * also hold rings/indicators in there). Returns null while the texture is
 * still loading (placeholder) or for sprite-less visuals (Spot overlays) —
 * those get no shadow until their art exists.
 */
function findBaseSprite(container: PIXI.Container): PIXI.Sprite | null {
	const vc = container.children.find((c) => c.label === "visualContent") as
		| PIXI.Container
		| undefined;
	if (!vc) return null;
	const labeled = vc.children.find((c) => c.label === "baseDesk");
	if (labeled instanceof PIXI.Sprite) return labeled;
	const sprite = vc.children.find((c) => c instanceof PIXI.Sprite);
	return (sprite as PIXI.Sprite | undefined) ?? null;
}

/**
 * Get (or bake) the dark blurred silhouette texture for a base texture.
 * Baked on a small offscreen 2D canvas: draw the art with a canvas blur
 * filter, then flood it with the shadow color via source-in — a uniform
 * soft dark shape that exactly matches the art's alpha. One bake per
 * template texture, shared by every instance.
 */
function getSilhouetteTexture(base: PIXI.Texture): SilhouetteTexture | null {
	if (base.destroyed) return null;
	const cached = silhouetteCache.get(base);
	if (cached && !cached.destroyed) return cached;

	const resource = (base.source as { resource?: CanvasImageSource })?.resource;
	if (!resource) return null;
	const srcW = (resource as { width?: number }).width ?? 0;
	const srcH = (resource as { height?: number }).height ?? 0;
	if (!srcW || !srcH) return null;

	const scale = Math.min(1, BAKE_MAX_EDGE / Math.max(srcW, srcH));
	const w = Math.max(1, Math.round(srcW * scale));
	const h = Math.max(1, Math.round(srcH * scale));

	const canvas = document.createElement("canvas");
	canvas.width = w + BAKE_PAD * 2;
	canvas.height = h + BAKE_PAD * 2;
	const ctx = canvas.getContext("2d");
	if (!ctx) return null;

	try {
		ctx.filter = `blur(${BAKE_BLUR}px)`;
		ctx.drawImage(resource, BAKE_PAD, BAKE_PAD, w, h);
	} catch {
		return null;
	}
	ctx.filter = "none";
	ctx.globalCompositeOperation = "source-in";
	ctx.fillStyle = SHADOW_COLOR_CSS;
	ctx.fillRect(0, 0, canvas.width, canvas.height);

	const tex = PIXI.Texture.from(canvas) as SilhouetteTexture;
	tex._contentW = w;
	tex._contentH = h;
	silhouetteCache.set(base, tex);
	return tex;
}

/** Evict silhouettes whose base texture got destroyed (cache clears). */
function pruneSilhouettes(): void {
	for (const [base, tex] of silhouetteCache) {
		if (base.destroyed) {
			if (!tex.destroyed) tex.destroy(true);
			silhouetteCache.delete(base);
		}
	}
}

let scheduledRaf = 0;

/**
 * RAF-debounced updateEntityShadows — for bursty callers (texture-load
 * completions, resize/rotate gesture ends) so N triggers in one frame
 * collapse into a single redraw.
 */
export function scheduleEntityShadowUpdate(): void {
	if (scheduledRaf) return;
	scheduledRaf = requestAnimationFrame(() => {
		scheduledRaf = 0;
		updateEntityShadows();
	});
}

/**
 * Redraw all entity shadows from the stored inputs + sun. Cheap enough to
 * call from the sun tick and the entity render passes; NEVER call per frame.
 */
export function updateEntityShadows(): void {
	const layer = layerRef;
	if (!layer || layer.destroyed) return;

	// Night / no data → clear everything
	if (!inputs || sunProgress === null || !inputs.foundation) {
		for (const s of shadowCache.values()) {
			s.parent?.removeChild(s);
			s.destroy();
		}
		shadowCache.clear();
		return;
	}

	const light = computeArcLightPos(inputs.foundation, inputs.mapOrientation, sunProgress);
	if (!light) return;

	pruneSilhouettes();

	// Sun elevation 0..1 (noon = 1) — high sun = shorter, slightly stronger
	// contact shadow; low sun = a touch longer and softer. Deliberately
	// tight: a contact shadow hugging the art, not a long cast shadow —
	// bigger offsets read as "floating".
	const elevation = Math.sin(Math.PI * Math.min(Math.max(sunProgress, 0), 1));
	const lengthFactor = 0.1 - 0.05 * elevation;
	const alpha = BASE_ALPHA * (0.7 + 0.3 * elevation);

	const liveIds = new Set<string>();

	for (const entity of inputs.entities) {
		const container = lookupContainer(entity.kind, entity.id);
		// Mirror culling (visible=false) and skip lifted (dragged) entities —
		// picked-up items lose their ground shadow until dropped.
		if (!container || container.destroyed || !container.visible || isEntityDragging(entity.id)) {
			continue;
		}

		const baseSprite = findBaseSprite(container);
		if (!baseSprite) continue;
		const silhouette = getSilhouetteTexture(baseSprite.texture);
		if (!silhouette) continue;

		liveIds.add(entity.id);

		// Live art geometry, read off the display tree so the shadow matches
		// EXACTLY what's on screen — resized objects (sprite scale is updated
		// live) and composite desks (Corner/Cube: the art extends beyond the
		// baseRect footprint, and visualContent is offset so the baseRect —
		// not the template — centers on the container origin).
		const vc = baseSprite.parent as PIXI.Container;
		const artW = baseSprite.texture.width * Math.abs(baseSprite.scale.x) * Math.abs(vc.scale.x);
		const artH = baseSprite.texture.height * Math.abs(baseSprite.scale.y) * Math.abs(vc.scale.y);

		// Art center in container-local coords (sprite is center-anchored),
		// rotated into world space with the container.
		const localX = vc.position.x + baseSprite.position.x * vc.scale.x;
		const localY = vc.position.y + baseSprite.position.y * vc.scale.y;
		const cos = Math.cos(container.rotation);
		const sin = Math.sin(container.rotation);
		const ex = container.position.x + localX * cos - localY * sin;
		const ey = container.position.y + localX * sin + localY * cos;

		const maxDim = Math.max(artW, artH);

		// World-space direction AWAY from the sun
		let dx = ex - light.x;
		let dy = ey - light.y;
		const dist = Math.hypot(dx, dy) || 1;
		dx /= dist;
		dy /= dist;

		const offset = maxDim * lengthFactor;

		let s = shadowCache.get(entity.id);
		if (!s || s.destroyed) {
			s = new PIXI.Sprite(silhouette);
			s.label = `entity-shadow-${entity.id}`;
			s.anchor.set(0.5);
			s.eventMode = "none";
			layer.addChild(s);
			shadowCache.set(entity.id, s);
		} else if (s.texture !== silhouette) {
			s.texture = silhouette;
		}
		// Scale so the ART (content area, sans blur padding) matches the
		// on-screen art — the blur bleed extends proportionally beyond it.
		s.scale.set(artW / silhouette._contentW, artH / silhouette._contentH);
		s.rotation = container.rotation;
		s.alpha = alpha;
		s.position.set(ex + dx * offset, ey + dy * offset);
	}

	// Remove shadows for entities that vanished / got culled / are dragging
	for (const [id, s] of shadowCache) {
		if (!liveIds.has(id)) {
			s.parent?.removeChild(s);
			s.destroy();
			shadowCache.delete(id);
		}
	}
}
