/**
 * Floor polygon rendering — floor fill, building shadow, and material textures.
 *
 * Floor materials are vector patterns from map-core `floor-patterns.ts`: a
 * seamless SVG tile rasterized at TEXTURE_SCALE oversample (via the shared
 * SVG rasterizer in objects/textures) and tiled across the floor polygon
 * with a mask. Crisp at any zoom, no binary texture assets.
 */

import { clearContainer } from "../utils/clear-container";
import * as PIXI from "pixi.js";
import { buildFloorPatternSvg, resolveFloorPatternKey } from "@app/map-core";
import { TEXTURE_SCALE, getCachedTexture, loadTextureAsync } from "./objects/textures";

// ─── Types ──────────────────────────────────────────────────────────────────

export type FloorPoint = { x: number; y: number };

// ─── Hash ───────────────────────────────────────────────────────────────────

/**
 * Simple string hash for cache keys.
 */
export function hashString(str: string): string {
	let hash = 0;
	for (let i = 0; i < str.length; i++) {
		const char = str.charCodeAt(i);
		hash = (hash << 5) - hash + char;
		hash = hash & hash;
	}
	return hash.toString(36);
}

// ─── Floor Render Generation ────────────────────────────────────────────────

// Guards async texture swaps: a render that starts after this bumps makes any
// in-flight load from an earlier render a no-op.
let floorRenderGeneration = 0;

function incrementFloorRenderGeneration(): number {
	return ++floorRenderGeneration;
}

/**
 * Apply a tiled material texture masked to the floor polygon.
 */
function applyFloorMaterialTexture(
	container: PIXI.Container,
	polygon: FloorPoint[],
	texture: PIXI.Texture,
	tileScale: number,
): void {
	if (polygon.length < 3) return;

	// Compute polygon bounds
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	for (const v of polygon) {
		if (v.x < minX) minX = v.x;
		if (v.y < minY) minY = v.y;
		if (v.x > maxX) maxX = v.x;
		if (v.y > maxY) maxY = v.y;
	}

	const tilingSprite = new PIXI.TilingSprite({
		texture,
		width: maxX - minX,
		height: maxY - minY,
	});
	tilingSprite.tileScale.set(tileScale, tileScale);
	tilingSprite.position.set(minX, minY);

	// Create polygon mask
	const mask = new PIXI.Graphics();
	mask.poly(polygon);
	mask.fill({ color: 0xffffff });
	tilingSprite.mask = mask;

	container.addChild(mask);
	container.addChild(tilingSprite);
}

// ─── Floor Fill Rendering ───────────────────────────────────────────────────

/**
 * Render floor fill — solid color polygon or tiled material texture.
 * This layer goes BELOW sections so the floor color shows underneath.
 */
export function renderFloorFill(
	container: PIXI.Container,
	floorPolygon: FloorPoint[] | null,
	floorTextureKey?: string | null,
): void {
	clearContainer(container);

	if (!floorPolygon || floorPolygon.length < 3) return;

	const capturedGeneration = incrementFloorRenderGeneration();

	// ── Floor material pattern path ──
	// Unknown/legacy keys resolve to null and fall through to the solid fill.
	const resolved = resolveFloorPatternKey(floorTextureKey);
	if (resolved) {
		const cacheKey = `floor_${floorTextureKey}`;
		// Tile SVGs are authored at world scale and rasterized at
		// TEXTURE_SCALE oversample for crisp zooming — tile back down here.
		const tileScale = 1 / TEXTURE_SCALE;

		// If the rasterized tile is already cached, apply synchronously.
		const cached = getCachedTexture(cacheKey);
		if (cached) {
			applyFloorMaterialTexture(container, floorPolygon, cached, tileScale);
			return;
		}

		// Immediate fallback: the variant's representative color, so the
		// async texture swap doesn't flash white.
		const fallback = new PIXI.Graphics();
		fallback.poly(floorPolygon);
		fallback.fill({ color: resolved.variant.swatch });
		container.addChild(fallback);

		loadTextureAsync(buildFloorPatternSvg(resolved), cacheKey, {
			width: resolved.pattern.tileW,
			height: resolved.pattern.tileH,
		})
			.then((texture) => {
				if (capturedGeneration !== floorRenderGeneration) return;
				clearContainer(container);
				applyFloorMaterialTexture(container, floorPolygon, texture, tileScale);
			})
			.catch(() => {
				// Keep the solid fallback if rasterization fails.
			});

		return;
	}

	// ── Default solid-color floor fill ──
	const solidFill = new PIXI.Graphics();
	solidFill.poly(floorPolygon);
	solidFill.fill({ color: 0xffffff });
	container.addChild(solidFill);
}

// ─── Polygon Inflation ──────────────────────────────────────────────────────

/**
 * Inflate a polygon outward by a fixed perpendicular distance.
 *
 * Each vertex is pushed along the bisector of its two adjacent edge normals,
 * with the offset scaled by `1 / cos(half_angle)` so adjacent edges stay
 * parallel to the original after inflation (miter join). For straight-line
 * segments (degenerate bisector), falls back to a perpendicular offset.
 *
 * Used by the exterior-shadow renderer to derive the building's outer wall
 * outline from the floor polygon (inflate by EXTERIOR_WALL_PX/2).
 */
export function inflatePolygon(polygon: FloorPoint[], amount: number): FloorPoint[] {
	const n = polygon.length;
	if (n < 3) return polygon;

	// Determine winding via signed area so the outward normal points the
	// right way regardless of CW/CCW vertex order.
	let signedArea = 0;
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		signedArea += polygon[i].x * polygon[j].y - polygon[j].x * polygon[i].y;
	}
	const sign = signedArea >= 0 ? -1 : 1;

	const result: FloorPoint[] = [];
	for (let i = 0; i < n; i++) {
		const prev = (i - 1 + n) % n;
		const next = (i + 1) % n;

		const e1x = polygon[i].x - polygon[prev].x;
		const e1y = polygon[i].y - polygon[prev].y;
		const e1Len = Math.sqrt(e1x * e1x + e1y * e1y);

		const e2x = polygon[next].x - polygon[i].x;
		const e2y = polygon[next].y - polygon[i].y;
		const e2Len = Math.sqrt(e2x * e2x + e2y * e2y);

		if (e1Len < 0.001 || e2Len < 0.001) {
			result.push(polygon[i]);
			continue;
		}

		const n1x = sign * (-e1y / e1Len);
		const n1y = sign * (e1x / e1Len);
		const n2x = sign * (-e2y / e2Len);
		const n2y = sign * (e2x / e2Len);

		let bx = n1x + n2x;
		let by = n1y + n2y;
		const bLen = Math.sqrt(bx * bx + by * by);

		if (bLen < 0.001) {
			result.push({
				x: polygon[i].x + n1x * amount,
				y: polygon[i].y + n1y * amount,
			});
		} else {
			bx /= bLen;
			by /= bLen;
			const cosHalf = n1x * bx + n1y * by;
			const scaledAmount = cosHalf > 0.1 ? amount / cosHalf : amount;
			result.push({
				x: polygon[i].x + bx * scaledAmount,
				y: polygon[i].y + by * scaledAmount,
			});
		}
	}
	return result;
}

// ─── Cache Cleanup ──────────────────────────────────────────────────────────

/**
 * Invalidate in-flight floor renders on canvas teardown. The rasterized
 * pattern textures live in the shared object texture cache (`floor_*` keys)
 * and are destroyed by `clearObjectTextureCache()` in the same teardown —
 * bumping the generation here makes any pending async swap a no-op so a
 * destroyed texture can never reach the render batcher.
 */
export function clearFloorCache(): void {
	floorRenderGeneration++;
}
