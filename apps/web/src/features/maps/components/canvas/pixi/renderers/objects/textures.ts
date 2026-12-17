/**
 * Texture generation, SVG-to-texture, PNG loading, and cache management for objects
 */

import { ensureSvgXmlns } from "@app/map-core";
import * as PIXI from "pixi.js";

// Texture cache for objects
export const textureCache = new Map<string, PIXI.Texture>();
const loadingCache = new Map<string, Promise<PIXI.Texture>>();

/** Render textures at higher resolution for crisp zooming */
export const TEXTURE_SCALE = 4;

/**
 * Get a texture from cache if it exists (synchronous check)
 */
export function getCachedTexture(cacheKey: string): PIXI.Texture | undefined {
	return textureCache.get(cacheKey);
}

/**
 * Create a placeholder graphic while texture loads
 */
export function createPlaceholder(w: number, h: number, color: number): PIXI.Graphics {
	const placeholder = new PIXI.Graphics();
	placeholder.roundRect(-w / 2, -h / 2, w, h, 4);
	placeholder.fill({ color, alpha: 0.2 });
	placeholder.stroke({ color, width: 1, alpha: 0.5 });
	return placeholder;
}

/**
 * Load SVG texture asynchronously
 */
export async function loadTextureAsync(
	svgContent: string,
	cacheKey: string,
	nativeSize: { width: number; height: number } | null,
): Promise<PIXI.Texture> {
	const cached = textureCache.get(cacheKey);
	if (cached) return cached;

	const loading = loadingCache.get(cacheKey);
	if (loading) return loading;

	const loadPromise = createTextureFromSvgAsync(svgContent, nativeSize);
	loadingCache.set(cacheKey, loadPromise);

	try {
		const texture = await loadPromise;
		textureCache.set(cacheKey, texture);
		loadingCache.delete(cacheKey);
		return texture;
	} catch (error) {
		loadingCache.delete(cacheKey);
		throw error;
	}
}

/**
 * Create a PixiJS texture from SVG string asynchronously
 */
function createTextureFromSvgAsync(
	svgString: string,
	nativeSize: { width: number; height: number } | null,
): Promise<PIXI.Texture> {
	return new Promise((resolve, reject) => {
		try {
			if (!svgString || svgString.length === 0) {
				reject(new Error("Empty SVG string"));
				return;
			}

			let processedSvg = ensureSvgXmlns(svgString);

			if (nativeSize && !processedSvg.includes("width=")) {
				processedSvg = processedSvg.replace(
					"<svg",
					`<svg width="${nativeSize.width}" height="${nativeSize.height}"`,
				);
			}

			const blob = new Blob([processedSvg], { type: "image/svg+xml" });
			const url = URL.createObjectURL(blob);

			const img = new Image();

			img.onload = () => {
				URL.revokeObjectURL(url);

				const canvas = document.createElement("canvas");
				const ctx = canvas.getContext("2d");
				if (!ctx) {
					reject(new Error("Failed to get canvas context"));
					return;
				}

				const width = nativeSize?.width ?? img.naturalWidth ?? img.width;
				const height = nativeSize?.height ?? img.naturalHeight ?? img.height;

				// Render at higher resolution for crisp zooming
				const scaledWidth = width * TEXTURE_SCALE;
				const scaledHeight = height * TEXTURE_SCALE;

				canvas.width = scaledWidth;
				canvas.height = scaledHeight;
				// No desaturation filter here: object SVGs are AUTHORED on the
				// grey base ramp (role classes, see core-domain object-themes).
				// Themes recolor via an injected <style> before rasterization.
				ctx.drawImage(img, 0, 0, scaledWidth, scaledHeight);

				const texture = PIXI.Texture.from(canvas);
				// Mipmaps: without them, minification (viewport zoom < 1) of
				// the 4× oversampled art aliases badly — sub-pixel lines
				// shimmer in and out as the sampling grid shifts. Static
				// texture, so generation is a one-time cost on upload.
				texture.source.autoGenerateMipmaps = true;
				resolve(texture);
			};

			img.onerror = () => {
				URL.revokeObjectURL(url);
				reject(new Error("Failed to load SVG image"));
			};

			img.src = url;
		} catch (error) {
			reject(error);
		}
	});
}

/**
 * Clear the object texture cache
 */
export function clearObjectTextureCache(): void {
	for (const texture of textureCache.values()) {
		texture.destroy(true);
	}
	textureCache.clear();
	loadingCache.clear();
}
