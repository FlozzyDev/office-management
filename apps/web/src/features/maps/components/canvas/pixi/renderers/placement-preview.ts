/**
 * Placement Preview Renderer for PixiJS
 *
 * Two layers of feedback while a template (icon / object / space) is pending
 * placement:
 *
 * 1. A translucent OUTLINE of the piece where a click would place it (the
 *    cursor position after the alignment-guide snap).
 * 2. A game-feel GHOST: the actual template art floating "in the air" above
 *    the cursor — lazily lerping toward the pointer (keeps up, but with a
 *    little lag), gently bobbing. Runs its own RAF loop ONLY while a preview
 *    is active (no ticker — ADR 0005). Under reduced motion the ghost
 *    follows instantly with no bob.
 *
 * The position + size is set via setPlacementPreviewState() and drawn
 * into the dedicated placementPreview layer container. Passing null clears
 * everything (outline, ghost, RAF).
 */

import { prefersReducedMotion } from "@/lib/utils";
import * as PIXI from "pixi.js";
import { clearContainer } from "../utils/clear-container";
import { textureFromImage } from "../utils/image-texture";

// Sage green to match the active state in the picker
const FILL_COLOR = 0x5c9069;
const FILL_ALPHA = 0.18;
const STROKE_COLOR = 0x5c9069;
const STROKE_WIDTH = 2;
const STROKE_ALPHA = 0.9;

/** How high the ghost floats above the cursor (world px). */
const HOVER_LIFT = 14;
/** Lerp convergence per frame — lazy but keeps up with the mouse. */
const FOLLOW_LERP = 0.25;
/** Bob amplitude (world px) and period (ms). */
const BOB_AMPLITUDE = 1.8;
const BOB_PERIOD_MS = 1400;

interface PlacementPreviewState {
	/** Center X of the placed piece, in world (viewport) coordinates */
	centerX: number;
	/** Center Y of the placed piece, in world (viewport) coordinates */
	centerY: number;
	/** Piece size in map pixels */
	width: number;
	height: number;
	/** Template id — keys the ghost texture */
	templateId?: string;
	/** Template art: raw SVG markup, data URI, or https URL. Icons arrive
	 * pre-tinted and objects pre-themed (SVG-string substitution upstream),
	 * so the ghost needs no color handling of its own. */
	svgData?: string;
}

let currentPreview: PlacementPreviewState | null = null;
let layerRef: PIXI.Container | null = null;

// Persistent children (rebuilt per preview session, not per pointermove)
let footprintG: PIXI.Graphics | null = null;
let ghostSprite: PIXI.Sprite | null = null;
let ghostTemplateId: string | null = null;

// Ghost follow state
let ghostX = 0;
let ghostY = 0;
let rafId = 0;
/** Monotonic token — invalidates in-flight async texture loads on clear/swap */
let loadToken = 0;

// Tiny local texture cache (template art → texture), survives sessions;
// destroyed textures (app teardown) are detected and reloaded.
const ghostTextureCache = new Map<string, PIXI.Texture>();

function loadGhostTexture(svgData: string): Promise<PIXI.Texture> {
	return new Promise((resolve, reject) => {
		const isUrl = svgData.startsWith("data:") || /^https?:\/\//.test(svgData);
		let objectUrl: string | null = null;

		const img = new Image();
		if (/^https?:\/\//.test(svgData)) {
			img.crossOrigin = "anonymous";
		}
		img.onload = () => {
			if (objectUrl) URL.revokeObjectURL(objectUrl);
			textureFromImage(img).then(resolve, reject);
		};
		img.onerror = () => {
			if (objectUrl) URL.revokeObjectURL(objectUrl);
			reject(new Error("Failed to load ghost texture"));
		};

		if (isUrl) {
			img.src = svgData;
		} else {
			// Raw SVG markup → blob URL
			let processed = svgData;
			if (!processed.includes("xmlns")) {
				processed = processed.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
			}
			const blob = new Blob([processed], { type: "image/svg+xml" });
			objectUrl = URL.createObjectURL(blob);
			img.src = objectUrl;
		}
	});
}

/** Tear down the ghost sprite, keep the layer. */
function destroyGhost(): void {
	loadToken++;
	if (ghostSprite) {
		ghostSprite.parent?.removeChild(ghostSprite);
		// Texture is cached/shared — don't destroy it with the sprite.
		ghostSprite.destroy({ children: true, texture: false });
		ghostSprite = null;
	}
	ghostTemplateId = null;
}

/** Full teardown: RAF + all children. */
function teardown(): void {
	if (rafId) {
		cancelAnimationFrame(rafId);
		rafId = 0;
	}
	destroyGhost();
	footprintG = null;
	if (layerRef && !layerRef.destroyed) {
		clearContainer(layerRef);
	}
}

/** The float loop — lazy follow + bob. Runs only while a preview is active. */
function tick(now: number): void {
	rafId = 0;
	if (!currentPreview || !layerRef || layerRef.destroyed) return;

	const targetX = currentPreview.centerX;
	const targetY = currentPreview.centerY;
	const reduced = prefersReducedMotion();

	if (reduced) {
		ghostX = targetX;
		ghostY = targetY;
	} else {
		ghostX += (targetX - ghostX) * FOLLOW_LERP;
		ghostY += (targetY - ghostY) * FOLLOW_LERP;
		// Snap when close so the ghost fully settles
		if (Math.abs(targetX - ghostX) < 0.5) ghostX = targetX;
		if (Math.abs(targetY - ghostY) < 0.5) ghostY = targetY;
	}

	const bob = reduced ? 0 : Math.sin((now / BOB_PERIOD_MS) * Math.PI * 2) * BOB_AMPLITUDE;

	if (ghostSprite && !ghostSprite.destroyed) {
		ghostSprite.position.set(ghostX, ghostY - HOVER_LIFT + bob);
	}

	rafId = requestAnimationFrame(tick);
}

/**
 * Update the placement preview state. Pass null to clear.
 * Caller is responsible for invoking renderPlacementPreview() afterwards.
 */
export function setPlacementPreviewState(state: PlacementPreviewState | null): void {
	currentPreview = state;
}

/**
 * Render (or clear) the placement preview into the given container.
 * Reads from module-level state set via setPlacementPreviewState().
 */
export function renderPlacementPreview(container: PIXI.Container): void {
	layerRef = container;

	if (!currentPreview) {
		teardown();
		return;
	}

	const { centerX, centerY, width: w, height: h, templateId, svgData } = currentPreview;
	// Ghost identity includes the art content, not just the template — the
	// same icon template re-armed with a different default tint carries
	// different (pre-tinted) svgData and must rebuild + re-cache its ghost.
	const ghostKey =
		templateId && svgData ? `${templateId}:${svgData.length}:${svgData.slice(0, 160)}` : null;

	// ── Outline (where the piece will land) ─────────────────────────────
	if (!footprintG || footprintG.destroyed || footprintG.parent !== container) {
		clearContainer(container);
		footprintG = new PIXI.Graphics();
		footprintG.label = "placement-preview-footprint";
		footprintG.eventMode = "none";
		container.addChild(footprintG);
		// Layer was wiped — ghost children must be rebuilt too
		ghostSprite = null;
		ghostTemplateId = null;
	}
	footprintG.clear();
	footprintG.roundRect(centerX - w / 2, centerY - h / 2, w, h, 4);
	footprintG.fill({ color: FILL_COLOR, alpha: FILL_ALPHA });
	footprintG.stroke({ width: STROKE_WIDTH, color: STROKE_COLOR, alpha: STROKE_ALPHA });

	// ── Ghost (floats above the cursor; lazily follows via RAF) ─────────
	if (ghostKey && svgData && ghostKey !== ghostTemplateId) {
		destroyGhost();
		ghostTemplateId = ghostKey;
		// Seed the follow position at the cursor so there's no fly-in from (0,0)
		ghostX = centerX;
		ghostY = centerY;

		const attach = (texture: PIXI.Texture) => {
			if (!currentPreview || currentPreview.templateId !== templateId) return;
			if (!layerRef || layerRef.destroyed) return;

			ghostSprite = new PIXI.Sprite(texture);
			ghostSprite.label = "placement-preview-ghost";
			ghostSprite.anchor.set(0.5);
			ghostSprite.eventMode = "none";
			ghostSprite.alpha = 0.85;
			// Size the art to the piece (preserve aspect within it)
			const scale = Math.min(w / texture.width, h / texture.height);
			ghostSprite.scale.set(scale);
			ghostSprite.position.set(ghostX, ghostY - HOVER_LIFT);
			layerRef.addChild(ghostSprite);
		};

		const cached = ghostTextureCache.get(ghostKey);
		if (cached && !cached.destroyed) {
			attach(cached);
		} else {
			ghostTextureCache.delete(ghostKey);
			const token = ++loadToken;
			loadGhostTexture(svgData)
				.then((texture) => {
					ghostTextureCache.set(ghostKey, texture);
					if (token !== loadToken) return; // cleared/swapped mid-load
					attach(texture);
				})
				.catch(() => {
					// Outline-only fallback — no ghost for unloadable art
				});
		}
	}

	// Keep the float loop alive while a preview exists
	if (!rafId) {
		rafId = requestAnimationFrame(tick);
	}
}
