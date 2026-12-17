/**
 * Entity Handles — shared factory functions for resize and rotation
 * handles used by icons, objects, and spaces.
 *
 * All state interactions flow through callbacks — this module does NOT
 * import any entity-specific state modules (icons/state, objects/state, etc.).
 */

import { type Size, widthFromCornerDrag } from "@app/map-core";
import * as PIXI from "pixi.js";

// ─── Default Constants ───────────────────────────────────────────────

const DEFAULT_HANDLE_COLOR = 0x5c9069; // sage green
const DEFAULT_HANDLE_SIZE = 10;
const DEFAULT_ROTATION_OFFSET = 12;
const DEFAULT_ROTATION_HANDLE_RADIUS = 5;
const DEFAULT_MAX_DELTA_DEG = 8;
const ROTATION_SNAP_STEP_DEG = 30;
const ROTATION_SNAP_STEP_RAD = (ROTATION_SNAP_STEP_DEG * Math.PI) / 180;
const FONT_FAMILY = "DM Sans, Inter, sans-serif";
const FADE_DELAY_MS = 2000;

// ─── Result Interfaces ───────────────────────────────────────────────

export interface ResizeHandleResult {
	handle: PIXI.Graphics;
	sizeOverlay: PIXI.Container;
	updatePosition: (w: number, h: number) => void;
	dispose: () => void;
}

export interface RotationHandleResult {
	handle: PIXI.Graphics;
	/** Text overlay that displays the current angle while the handle is held,
	 * then fades. Caller should add to a counter-rotated layer (e.g. handleGroup)
	 * at the position they want — (0, 0) places it at entity center. */
	overlay: PIXI.Text;
	updatePosition: (w: number, h: number) => void;
	dispose: () => void;
}

// ─── Option Interfaces ───────────────────────────────────────────────

interface ResizeHandleOptions {
	initialW: number;
	initialH: number;
	color?: number;
	handleSize?: number;
	/** The allowed size nearest to a requested width (limits and aspect ratio). */
	clampSize: (requestedWidth: number) => Size;
	getContainer: () => PIXI.Container | null;
	onResizeStart?: () => void;
	onResizeMove?: (size: Size) => void;
	onResizeEnd?: (size: Size) => void;
}

interface RotationHandleOptions {
	initialW: number;
	initialH: number;
	offset?: number;
	color?: number;
	handleRadius?: number;
	maxDeltaDeg?: number;
	getContainer: () => PIXI.Container | null;
	onRotateStart?: () => void;
	onRotateMove?: (angleDeg: number) => void;
	onRotateEnd?: (angleDeg: number) => void;
}

// ─── 1. Resize Handle (SE corner) ────────────────────────────────────

/**
 * Creates a single SE corner handle that resizes an entity about its centre,
 * in pixels. The caller's `clampSize` decides the limits and the aspect ratio.
 * 10×10 white square with sage green 1px border at (w/2, h/2).
 * Uses globalpointermove/globalpointerup for reliable drag tracking.
 */
export function createResizeHandle(options: ResizeHandleOptions): ResizeHandleResult {
	const {
		initialW,
		initialH,
		color = DEFAULT_HANDLE_COLOR,
		handleSize = DEFAULT_HANDLE_SIZE,
		clampSize,
		getContainer,
		onResizeStart,
		onResizeMove,
		onResizeEnd,
	} = options;

	// --- Handle graphic ---
	const handle = new PIXI.Graphics();
	handle.label = "resizeHandle";
	handle.rect(-handleSize / 2, -handleSize / 2, handleSize, handleSize);
	handle.fill({ color: 0xffffff });
	handle.stroke({ width: 1, color });
	handle.position.set(initialW / 2, initialH / 2);
	handle.eventMode = "static";
	handle.cursor = "nwse-resize";

	// --- Size overlay ---
	const sizeOverlay = new PIXI.Text({
		text: "",
		style: {
			fontFamily: FONT_FAMILY,
			fontSize: 48,
			fill: color,
			fontWeight: "700",
			align: "center",
			// Black outline so the sage text reads clearly over any entity
			// art (same treatment as the rotation overlay below — green
			// icons made the unstroked readout invisible).
			stroke: { color: 0x000000, width: 4, join: "round" },
		},
	});
	sizeOverlay.anchor.set(0.5);
	sizeOverlay.scale.set(0.5);
	sizeOverlay.visible = false;
	sizeOverlay.eventMode = "none";
	sizeOverlay.label = "sizeOverlay";

	let fadeTimer: ReturnType<typeof setTimeout> | null = null;

	// --- Resize state ---
	let isResizing = false;
	let startW = initialW;
	let startH = initialH;
	let startMouseX = 0;
	let startMouseY = 0;
	// Outward drag axis (unit vector, parent space) captured at drag start:
	// from the entity's center through the grabbed handle. Projecting the
	// pointer delta onto this axis makes the drag rotation-invariant — pulling
	// away from center always grows, at every rotation. (Raw parent-space
	// dx/dy inverted at 180°/270° because the handle layer rotates with the
	// entity while the pointer delta doesn't.)
	let axisX = Math.SQRT1_2;
	let axisY = Math.SQRT1_2;

	handle.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
		isResizing = true;
		// startW/startH are the entity's CURRENT size — maintained by
		// updatePosition() while idle and by finishResize() after a drag.
		// Do NOT reset them to initialW/initialH here: that re-baselines every
		// drag to the creation-time size, so resizing an already-resized
		// entity snaps it back to its original dimensions first.

		const container = getContainer();
		const parent = container?.parent;
		if (container && parent) {
			const localPos = parent.toLocal(e.global);
			startMouseX = localPos.x;
			startMouseY = localPos.y;
			const outX = localPos.x - container.x;
			const outY = localPos.y - container.y;
			const outLen = Math.hypot(outX, outY);
			if (outLen > 0.001) {
				axisX = outX / outLen;
				axisY = outY / outLen;
			} else {
				// Degenerate grab at the exact center — fall back to the
				// entity's rotated SE diagonal.
				const diag = container.rotation + Math.PI / 4;
				axisX = Math.cos(diag);
				axisY = Math.sin(diag);
			}
			// Counter-rotate the size readout so its digits stay upright in
			// world space — it lives in the rotating handle layer (same
			// treatment as the rotation overlay below).
			sizeOverlay.rotation = -container.rotation;
		}

		onResizeStart?.();
		e.stopPropagation();
	});

	handle.on("globalpointermove", (e: PIXI.FederatedPointerEvent) => {
		if (!isResizing) return;

		const container = getContainer();
		const parent = container?.parent;
		if (!parent) return;

		const localPos = parent.toLocal(e.global);
		// Signed distance dragged along the outward axis (rotation-invariant:
		// positive = away from center = grow, at every rotation).
		const delta = (localPos.x - startMouseX) * axisX + (localPos.y - startMouseY) * axisY;

		const size = clampSize(widthFromCornerDrag({ width: startW, height: startH }, delta));

		// Update handle position
		handle.position.set(size.width / 2, size.height / 2);

		sizeOverlay.text = `${size.width}×${size.height}`;
		sizeOverlay.visible = true;
		sizeOverlay.alpha = 1;
		if (fadeTimer) {
			clearTimeout(fadeTimer);
			fadeTimer = null;
		}

		onResizeMove?.(size);
	});

	const finishResize = () => {
		if (!isResizing) return;
		isResizing = false;

		// The final size becomes the baseline for the next drag (also kept
		// fresh by updatePosition() from the render pass while idle).
		startW = handle.position.x * 2;
		startH = handle.position.y * 2;

		onResizeEnd?.({ width: startW, height: startH });

		// Fade out overlay after 2s
		if (fadeTimer) clearTimeout(fadeTimer);
		fadeTimer = setTimeout(() => {
			const fadeInterval = setInterval(() => {
				sizeOverlay.alpha -= 0.05;
				if (sizeOverlay.alpha <= 0) {
					sizeOverlay.alpha = 0;
					sizeOverlay.visible = false;
					clearInterval(fadeInterval);
				}
			}, 16);
			fadeTimer = null;
		}, FADE_DELAY_MS);
	};

	handle.on("pointerup", finishResize);
	handle.on("pointerupoutside", finishResize);

	return {
		handle,
		sizeOverlay,
		updatePosition(w: number, h: number) {
			// Ignore external updates while a drag is in flight: mid-drag
			// re-renders (size previews update React state) would re-baseline
			// startW to the CURRENT drag size, compounding the scale math.
			if (isResizing) return;
			handle.position.set(w / 2, h / 2);
			startW = w;
			startH = h;
		},
		dispose() {
			if (fadeTimer) clearTimeout(fadeTimer);
			handle.removeAllListeners();
			handle.destroy();
			sizeOverlay.destroy();
		},
	};
}

// ─── 2. Rotation Handle ─────────────────────────────────────────────

/**
 * Creates an offset circle handle for free rotation (used by spaces & objects).
 * Circle at (w/2 + offset, h/2 + offset), cursor "grab".
 * Normalizes across atan2 discontinuity (±pi) and clamps per-frame delta.
 * Snaps the resulting rotation to the nearest 30° so rotation ticks through
 * 12 discrete angles.
 */
export function createRotationHandle(options: RotationHandleOptions): RotationHandleResult {
	const {
		initialW,
		initialH,
		offset = DEFAULT_ROTATION_OFFSET,
		color = DEFAULT_HANDLE_COLOR,
		handleRadius = DEFAULT_ROTATION_HANDLE_RADIUS,
		maxDeltaDeg = DEFAULT_MAX_DELTA_DEG,
		getContainer,
		onRotateStart,
		onRotateMove,
		onRotateEnd,
	} = options;

	const MAX_DELTA_RAD = (maxDeltaDeg * Math.PI) / 180;

	// --- Handle graphic ---
	const idleFill = 0xffffff;
	const activeFill = color;
	const ACTIVE_SCALE = 1.5;
	const handle = new PIXI.Graphics();
	handle.label = "rotationHandle";
	const paintHandle = (active: boolean) => {
		handle.clear();
		handle.circle(0, 0, handleRadius);
		handle.fill({ color: active ? activeFill : idleFill });
		handle.stroke({ width: 1, color });
		// Pop the handle slightly so it reads as "active" while held.
		handle.scale.set(active ? ACTIVE_SCALE : 1);
	};
	paintHandle(false);
	const initialHandleX = initialW / 2 + offset;
	const initialHandleY = initialH / 2 + offset;
	handle.position.set(initialHandleX, initialHandleY);
	handle.eventMode = "static";
	handle.cursor = "grab";

	// --- Angle overlay (briefly displays current degrees, then fades) ---
	const overlay = new PIXI.Text({
		text: "",
		style: {
			fontFamily: FONT_FAMILY,
			fontSize: 48,
			fill: color,
			fontWeight: "700",
			align: "center",
			// Black outline so the sage text reads clearly against any
			// background (light floors, dark wood textures, etc).
			stroke: { color: 0x000000, width: 4, join: "round" },
		},
	});
	overlay.anchor.set(0.5);
	overlay.scale.set(0.5);
	overlay.visible = false;
	overlay.eventMode = "none";
	overlay.label = "rotationOverlay";
	// Sit comfortably below the rotation handle — clear of both the idle
	// radius and the active (scaled-up) radius so the text never overlaps it.
	const OVERLAY_GAP = handleRadius * ACTIVE_SCALE + 18;
	overlay.position.set(initialHandleX, initialHandleY + OVERLAY_GAP);

	let fadeTimer: ReturnType<typeof setTimeout> | null = null;
	let fadeInterval: ReturnType<typeof setInterval> | null = null;

	const showOverlay = (angleDeg: number) => {
		const normalized = ((Math.round(angleDeg) % 360) + 360) % 360;
		overlay.text = `${normalized}°`;
		overlay.visible = true;
		overlay.alpha = 1;
		if (fadeTimer) {
			clearTimeout(fadeTimer);
			fadeTimer = null;
		}
		if (fadeInterval) {
			clearInterval(fadeInterval);
			fadeInterval = null;
		}
	};

	const fadeOverlay = () => {
		if (fadeTimer) clearTimeout(fadeTimer);
		if (fadeInterval) clearInterval(fadeInterval);
		fadeTimer = setTimeout(() => {
			fadeInterval = setInterval(() => {
				overlay.alpha -= 0.05;
				if (overlay.alpha <= 0) {
					overlay.alpha = 0;
					overlay.visible = false;
					if (fadeInterval) {
						clearInterval(fadeInterval);
						fadeInterval = null;
					}
				}
			}, 16);
			fadeTimer = null;
		}, FADE_DELAY_MS);
	};

	// --- Rotation state ---
	// `rawRotation` accumulates the unclamped, unsnapped rotation each frame.
	// `container.rotation` is the snapped value the user sees. Tracking these
	// separately is what makes 30° snap work with the per-frame delta clamp —
	// otherwise a clamped 8° step would never cross the 15° snap threshold and
	// rotation would be stuck at the starting angle.
	let isRotating = false;
	let prevAngle = 0;
	let rawRotation = 0;

	handle.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
		const container = getContainer();
		if (!container) return;
		const parent = container.parent;
		if (!parent) return;

		const localPos = parent.toLocal(e.global);
		isRotating = true;
		prevAngle = Math.atan2(localPos.y - container.y, localPos.x - container.x);
		rawRotation = container.rotation;

		paintHandle(true);
		// Counter-rotate the overlay so its text reads horizontally in world
		// space even though it lives inside the (rotating) handle layer.
		overlay.rotation = -container.rotation;
		showOverlay((container.rotation * 180) / Math.PI);

		onRotateStart?.();
		e.stopPropagation();
	});

	handle.on("globalpointermove", (e: PIXI.FederatedPointerEvent) => {
		if (!isRotating) return;
		const container = getContainer();
		if (!container) return;
		const parent = container.parent;
		if (!parent) return;

		const localPos = parent.toLocal(e.global);
		const currentAngle = Math.atan2(localPos.y - container.y, localPos.x - container.x);

		// Compute delta and normalize to [-pi, pi] to avoid atan2 discontinuity
		let delta = currentAngle - prevAngle;
		if (delta > Math.PI) delta -= 2 * Math.PI;
		if (delta < -Math.PI) delta += 2 * Math.PI;

		// Clamp to max degrees per frame for smooth feel
		delta = Math.max(-MAX_DELTA_RAD, Math.min(MAX_DELTA_RAD, delta));

		// Accumulate raw rotation; display snapped to 30°.
		rawRotation += delta;
		container.rotation = Math.round(rawRotation / ROTATION_SNAP_STEP_RAD) * ROTATION_SNAP_STEP_RAD;
		prevAngle = currentAngle;

		// Keep overlay text upright as the entity rotates.
		overlay.rotation = -container.rotation;

		const angleDeg = (container.rotation * 180) / Math.PI;
		showOverlay(angleDeg);
		onRotateMove?.(angleDeg);
	});

	const finishRotation = () => {
		if (!isRotating) return;
		isRotating = false;

		paintHandle(false);
		fadeOverlay();

		const container = getContainer();
		const angleDeg = container ? (container.rotation * 180) / Math.PI : 0;
		onRotateEnd?.(angleDeg);
	};

	handle.on("pointerup", finishRotation);
	handle.on("pointerupoutside", finishRotation);

	return {
		handle,
		overlay,
		updatePosition(w: number, h: number) {
			const hx = w / 2 + offset;
			const hy = h / 2 + offset;
			handle.position.set(hx, hy);
			overlay.position.set(hx, hy + OVERLAY_GAP);
		},
		dispose() {
			if (fadeTimer) clearTimeout(fadeTimer);
			if (fadeInterval) clearInterval(fadeInterval);
			handle.removeAllListeners();
			handle.destroy();
			overlay.destroy();
		},
	};
}
