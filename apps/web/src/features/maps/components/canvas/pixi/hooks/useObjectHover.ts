/**
 * useObjectHover — viewer-mode hover affordance for floor objects.
 *
 * Objects are deliberately NON-interactive in viewer mode (eventMode
 * "none") so they never swallow clicks meant for what's underneath — a
 * table inside a bookable meeting-room Area is common, and PIXI would
 * route the tap to the topmost interactive container. So instead of
 * container handlers, this hook AABB hit-tests the objects list on canvas
 * pointermove (same math as the dblclick hit-walk; objects are few, a
 * linear pass per move is nothing).
 *
 * Hover-in: a soft sage OUTLINE hugging the artwork itself (baked from the
 * SVG's alpha — see utils/silhouette-outline.ts). Deliberately NOT the
 * rectangular selection ring, and deliberately NO hover-scale lift — both
 * read as "clickable", while this hover is purely an identification aid
 * for something that can't be clicked (owner call 2026-07-14: spaces keep
 * their lift, objects don't). Stay hovered ≥1s (OBJECT_NAME_DWELL_MS) and
 * the object's name pops up next to the cursor (MapPage renders the pill
 * via onHoverObjectName) — the delay keeps names from firing during
 * casual panning.
 *
 * Admin mode: inert — objects have their own interactive hover there.
 */

import * as PIXI from "pixi.js";
import { type RefObject, useEffect, useRef } from "react";
import type { ObjectInstance } from "../../../../types";
import { entitySize } from "../entity-size";
import { containerCache } from "../renderers/objects/state";
import { getOutlineTexture } from "../utils/silhouette-outline";

/** Dwell before the object-name popup appears (casual-pass-through guard). */
export const OBJECT_NAME_DWELL_MS = 1000;
const OUTLINE_LABEL = "viewerHoverOutline";
const OUTLINE_ALPHA = 0.85;

interface UseObjectHoverParams {
	appRef: RefObject<PIXI.Application | null>;
	viewportRef: RefObject<PIXI.Container | null>;
	objects: ObjectInstance[];
	objectTemplates: Map<string, import("@/lib/api").ObjectTemplate>;
	isEditMode: boolean;
	/** Bumped when the PIXI app (re)initializes — re-attaches listeners. */
	renderKey: number;
	/** Dwell popup show (id + screen pos) / hide (null, null). */
	onHoverObjectName?: (
		objectId: string | null,
		mousePosition: { x: number; y: number } | null,
	) => void;
}

export function useObjectHover({
	appRef,
	viewportRef,
	objects,
	objectTemplates,
	isEditMode,
	renderKey,
	onHoverObjectName,
}: UseObjectHoverParams): void {
	// Refs so the pointermove handler always reads current data without
	// re-attaching listeners on every objects/callback change.
	const objectsRef = useRef(objects);
	objectsRef.current = objects;
	const templatesRef = useRef(objectTemplates);
	templatesRef.current = objectTemplates;
	const callbackRef = useRef(onHoverObjectName);
	callbackRef.current = onHoverObjectName;

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey re-runs the effect when PixiJS is ready; refs are stable
	useEffect(() => {
		const app = appRef.current;
		const viewport = viewportRef.current;
		if (!app || !viewport || isEditMode) return;
		const canvas = app.canvas as HTMLCanvasElement;

		let hoveredId: string | null = null;
		let dwellTimer: number | null = null;
		let tooltipShown = false;
		let lastClientX = 0;
		let lastClientY = 0;

		const lookupContainer = (id: string) => {
			const container = containerCache.get(id);
			return container && !container.destroyed ? container : undefined;
		};

		const outlineOn = (obj: ObjectInstance) => {
			const container = lookupContainer(obj.id);
			if (!container) return;

			// The art sprite lives inside "visualContent". Its live local size
			// (texture × scale) tells us how to fit the outline — exact even for
			// resized objects. No sprite yet (texture loading) → no outline.
			const vc = container.children.find((c) => c.label === "visualContent") as
				| PIXI.Container
				| undefined;
			const artSprite = vc?.children.find((c) => c instanceof PIXI.Sprite) as
				| PIXI.Sprite
				| undefined;
			if (!vc || !artSprite) return;
			const outlineTex = getOutlineTexture(artSprite.texture);
			if (!outlineTex) return;

			const artLocalW =
				artSprite.texture.width * Math.abs(artSprite.scale.x) * Math.abs(vc.scale.x);
			const artLocalH =
				artSprite.texture.height * Math.abs(artSprite.scale.y) * Math.abs(vc.scale.y);

			// Direct child of the object container (NOT visualContent — the
			// renderer rescales every sprite in there with art-texture math,
			// which would distort the outline on a mid-hover re-render). It
			// rotates and hover-lifts with the container automatically.
			const outline = new PIXI.Sprite(outlineTex);
			outline.label = OUTLINE_LABEL;
			outline.anchor.set(0.5);
			outline.eventMode = "none";
			outline.alpha = OUTLINE_ALPHA;
			outline.scale.set(artLocalW / outlineTex._contentW, artLocalH / outlineTex._contentH);
			container.addChild(outline);
		};

		const outlineOff = (id: string) => {
			const container = lookupContainer(id);
			if (!container) return;
			const outline = container.children.find((c) => c.label === OUTLINE_LABEL);
			if (outline) {
				container.removeChild(outline);
				// Texture is cached/shared — destroy the sprite only.
				outline.destroy({ children: true, texture: false });
			}
		};

		const clearHover = () => {
			if (dwellTimer !== null) {
				window.clearTimeout(dwellTimer);
				dwellTimer = null;
			}
			if (hoveredId) outlineOff(hoveredId);
			hoveredId = null;
			if (tooltipShown) {
				callbackRef.current?.(null, null);
				tooltipShown = false;
			}
		};

		const onPointerMove = (e: PointerEvent) => {
			lastClientX = e.clientX;
			lastClientY = e.clientY;

			const rect = canvas.getBoundingClientRect();
			const world = viewport.toLocal({
				x: e.clientX - rect.left,
				y: e.clientY - rect.top,
			});

			// Topmost hit = last in render order, so scan backwards.
			let hit: ObjectInstance | null = null;
			const objs = objectsRef.current;
			for (let i = objs.length - 1; i >= 0; i--) {
				const obj = objs[i];
				const { width: rawW, height: rawH } = entitySize(
					obj.id,
					obj,
					templatesRef.current.get(obj.templateId),
				);
				const rot = ((obj.rotation % 360) + 360) % 360;
				const swap = rot === 90 || rot === 270;
				const w = swap ? rawH : rawW;
				const h = swap ? rawW : rawH;
				if (
					world.x >= obj.x - w / 2 &&
					world.x <= obj.x + w / 2 &&
					world.y >= obj.y - h / 2 &&
					world.y <= obj.y + h / 2
				) {
					hit = obj;
					break;
				}
			}

			if ((hit?.id ?? null) === hoveredId) return;
			clearHover();
			if (hit) {
				const hitId = hit.id;
				hoveredId = hitId;
				outlineOn(hit);
				dwellTimer = window.setTimeout(() => {
					dwellTimer = null;
					tooltipShown = true;
					callbackRef.current?.(hitId, { x: lastClientX, y: lastClientY });
				}, OBJECT_NAME_DWELL_MS);
			}
		};

		const onPointerLeave = () => clearHover();

		canvas.addEventListener("pointermove", onPointerMove);
		canvas.addEventListener("pointerleave", onPointerLeave);
		return () => {
			canvas.removeEventListener("pointermove", onPointerMove);
			canvas.removeEventListener("pointerleave", onPointerLeave);
			clearHover();
		};
	}, [isEditMode, renderKey]);
}
