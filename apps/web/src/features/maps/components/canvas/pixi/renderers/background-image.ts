/**
 * Background Image Renderer for Map Viewer
 *
 * Renders the uploaded floorplan image as a persistent PixiJS container.
 * The container is created once and updated in-place — never destroyed
 * and recreated on each frame.
 *
 * The floorplan is **non-interactive**. It cannot be dragged, resized,
 * or selected on the canvas. Position is fixed at whatever the trace
 * stores. Scale comes from `transform.scale`, set with the scale control
 * in the Upload tab. Rotation is handled at the master map
 * orientation level, which rotates the entire viewport, not this sprite
 * specifically.
 *
 * Container structure (center-anchored, like icons):
 *   bgContainer (eventMode="none")
 *   └── sprite (offset at -w/2, -h/2)
 */

import * as PIXI from "pixi.js";
import { textureFromImage } from "../utils/image-texture";

export interface BackgroundImageState {
	url: string | null;
	naturalWidth: number | null;
	naturalHeight: number | null;
	visible: boolean;
	transform: {
		x: number;
		y: number;
		scale: number;
	};
}

// ── Module-level persistent state ────────────────────────────────────

let bgContainer: PIXI.Container | null = null;
let bgSprite: PIXI.Sprite | null = null;

let cachedUrl: string | null = null;
let cachedTexture: PIXI.Texture | null = null;
let loadGeneration = 0;

// ── Container creation ───────────────────────────────────────────────

/**
 * Create the persistent background image container.
 * Called once when the image first loads.
 */
function createBgContainer(parentContainer: PIXI.Container): PIXI.Container {
	const container = new PIXI.Container();
	container.label = "bgImageContainer";
	// Floorplan is non-interactive — never receives pointer events.
	container.eventMode = "none";
	container.cursor = "default";

	bgSprite = new PIXI.Sprite();
	bgSprite.label = "bgSprite";
	bgSprite.eventMode = "none";
	container.addChild(bgSprite);

	parentContainer.addChild(container);
	bgContainer = container;
	return container;
}

// ── Public API ───────────────────────────────────────────────────────

/**
 * Update the background image. Called from useCanvasRendering on every render.
 * Creates the persistent container on first call, then updates in-place.
 */
export function renderBackgroundImage(
	parentContainer: PIXI.Container,
	backgroundImage: BackgroundImageState,
): void {
	// No image or not visible — hide container
	if (!backgroundImage.url || !backgroundImage.visible) {
		if (bgContainer) {
			bgContainer.visible = false;
		}
		return;
	}

	// URL changed — load new texture
	if (backgroundImage.url !== cachedUrl) {
		if (cachedTexture && !cachedTexture.destroyed) {
			cachedTexture.destroy(true);
		}
		cachedTexture = null;
		cachedUrl = backgroundImage.url;

		if (bgSprite) {
			bgSprite.texture = PIXI.Texture.EMPTY;
		}

		const img = new Image();
		if (backgroundImage.url.startsWith("http")) {
			img.crossOrigin = "anonymous";
		}

		const capturedGeneration = ++loadGeneration;

		img.onload = () => {
			void textureFromImage(img).then((texture) => {
				if (capturedGeneration !== loadGeneration) {
					texture.destroy(true);
					return;
				}
				cachedTexture = texture;
				applyTexture(parentContainer, backgroundImage);
			});
		};
		img.onerror = () => {
			console.warn("[BackgroundImage] Failed to load image");
		};
		img.src = backgroundImage.url;
		return;
	}

	// Texture already loaded — update
	if (cachedTexture && !cachedTexture.destroyed) {
		applyTexture(parentContainer, backgroundImage);
	}
}

/**
 * Apply loaded texture to the persistent container.
 */
function applyTexture(
	parentContainer: PIXI.Container,
	backgroundImage: BackgroundImageState,
): void {
	if (!cachedTexture || cachedTexture.destroyed) return;

	const { x, y, scale } = backgroundImage.transform;
	const natW = backgroundImage.naturalWidth ?? 0;
	const natH = backgroundImage.naturalHeight ?? 0;
	const displayW = natW * scale;
	const displayH = natH * scale;

	// Ensure container exists
	if (!bgContainer || bgContainer.destroyed) {
		createBgContainer(parentContainer);
	}

	// Ensure container is in the parent
	if (bgContainer && bgContainer.parent !== parentContainer) {
		parentContainer.addChild(bgContainer);
	}

	if (!bgContainer || !bgSprite) return;

	// Update sprite
	bgSprite.texture = cachedTexture;
	bgSprite.scale.set(scale);
	bgSprite.position.set(-displayW / 2, -displayH / 2);
	bgSprite.alpha = 1;

	// Position container at center of image
	bgContainer.position.set(x + displayW / 2, y + displayH / 2);
	bgContainer.visible = true;
}

/**
 * Clear the background image cache and destroy persistent container.
 * Call on unmount / cleanup.
 */
export function clearBackgroundImageCache(): void {
	if (bgContainer && !bgContainer.destroyed) {
		bgContainer.destroy({ children: true, texture: false });
	}
	bgContainer = null;
	bgSprite = null;

	if (cachedTexture && !cachedTexture.destroyed) {
		cachedTexture.destroy(true);
	}
	cachedTexture = null;
	cachedUrl = null;
	loadGeneration = 0;
}

// HMR: clear module-level caches on hot reload
if (import.meta.hot) {
	import.meta.hot.dispose(() => {
		clearBackgroundImageCache();
	});
}
