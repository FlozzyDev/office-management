/**
 * HTMLImageElement → PIXI.Texture, via ImageBitmap.
 *
 * WebGPU cannot upload an <img> directly: when handed one, Pixi redraws it
 * onto a 2D canvas on first upload and (in dev builds) warns about it, once
 * per texture. An ImageBitmap is the native upload type for BOTH renderers,
 * so convert once here and hand Pixi the bitmap — same as Pixi's own asset
 * loader does (`premultiplyAlpha: "premultiply"` matches its default). Falls
 * back to a canvas where the browser refuses to bitmap the image (some SVG
 * <img>s in Firefox).
 *
 * Every renderer that builds a texture from a decoded <img> goes through
 * this; the SVG rasterizers already draw to a canvas themselves.
 */

import * as PIXI from "pixi.js";

export async function textureFromImage(img: HTMLImageElement): Promise<PIXI.Texture> {
	const width = img.naturalWidth || img.width;
	const height = img.naturalHeight || img.height;
	try {
		const bitmap = await createImageBitmap(img, { premultiplyAlpha: "premultiply" });
		return PIXI.Texture.from(bitmap);
	} catch {
		const canvas = document.createElement("canvas");
		canvas.width = width;
		canvas.height = height;
		canvas.getContext("2d")?.drawImage(img, 0, 0, width, height);
		return PIXI.Texture.from(canvas);
	}
}
