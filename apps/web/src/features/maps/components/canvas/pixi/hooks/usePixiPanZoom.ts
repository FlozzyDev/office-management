/**
 * Pan/Zoom Setup for PixiJS Canvas
 * Pointer-event gesture layer: mouse wheel zoom + drag-to-pan, and touch
 * single-finger pan + two-finger pinch zoom.
 *
 * User-driven motions are eased for a Figma/Miro-grade feel:
 * - Wheel zoom accumulates a target scale and a RAF loop glides the viewport
 *   toward it, anchored at the cursor (no instant scale jumps).
 * - Drag-pan tracks pointer velocity and applies momentum on release.
 * - Pinch tracks the fingers DIRECTLY (no easing — glued to the gesture),
 *   anchored at the pinch midpoint; midpoint travel pans while zooming.
 */

import type * as PIXI from "pixi.js";
import { isTextInputTarget } from "../../../../lib/dom";
import { useAdminCanvasStore } from "../../../../store/admin-canvas-store";
import { MAX_SCALE, MIN_SCALE } from "../canvas-camera";
import { cancelTapCandidate, commitTapCandidate } from "../tap-gesture";

export interface PanZoomOptions {
	/** When true, left-click is reserved for item selection/drag — pan only via Space+drag or middle-mouse */
	isEditMode?: boolean;
}

/**
 * Viewport container carrying the user-motion cancel handle (set while
 * pan/zoom is wired up). Programmatic camera ops call it before tweening.
 */
export type ViewportWithUserMotion = PIXI.Container & {
	_stopUserMotion?: () => void;
};

/** Per-frame convergence factor for the wheel-zoom glide (0..1). */
const ZOOM_SMOOTHING = 0.35;
/** Wheel step applied to the zoom target per tick. */
const ZOOM_STEP = 1.1;
/** Per-frame velocity decay for pan momentum. */
const PAN_FRICTION = 0.92;
/** Minimum speed (px/frame) to start/continue a momentum glide. */
const PAN_MIN_START_SPEED = 2;
const PAN_MIN_SPEED = 0.2;
/** Touch movement (px) before a tap candidate becomes a pan. */
const TAP_SLOP_PX = 8;

type GesturePhase = "idle" | "mousePan" | "touchPan" | "pinch";

/**
 * Setup pan/zoom handlers on a PixiJS viewport container
 * Returns a cleanup function to remove event listeners
 *
 * Controls:
 * - Wheel: Zoom (eased, centered on mouse position)
 * - Space + drag / middle mouse: Pan (any mode)
 * - Left-drag: Pan (viewer mode only, disabled in admin mode)
 * - Touch: one finger pans (both modes — no Space key on touch),
 *   two fingers pinch-zoom anchored at the midpoint
 *
 * In admin mode, left-click is reserved for selecting/dragging items on the canvas.
 */
export function setupPanZoom(
	_app: PIXI.Application,
	viewport: PIXI.Container,
	container: HTMLElement,
	options: PanZoomOptions = {},
): () => void {
	const { isEditMode = false } = options;

	let phase: GesturePhase = "idle";
	let lastPosition = { x: 0, y: 0 };
	let spacePressed = false;

	// Touch/pen pointers currently down (mouse is tracked via phase alone)
	const pointers = new Map<number, { x: number; y: number }>();
	/** The pointer currently driving a touchPan */
	let panPointerId: number | null = null;
	/** Accumulated touch travel — past TAP_SLOP_PX the tap candidate dies */
	let touchTravel = 0;

	// Pinch state — captured when the second finger lands
	let pinch: {
		ids: [number, number];
		startDist: number;
		startScale: number;
		prevMid: { x: number; y: number };
	} | null = null;

	// Eased wheel-zoom state
	let zoomTarget: number | null = null;
	let zoomAnchor = { x: 0, y: 0 };
	let zoomRaf = 0;

	// Pan momentum state
	let velocity = { x: 0, y: 0 };
	let lastMoveTime = 0;
	let inertiaRaf = 0;

	// Helper to get the default cursor based on mode
	// - Viewer mode: grab cursor (can pan by clicking and dragging)
	// - Admin mode: default cursor — EXCEPT when the Pan tool is toggled on
	//   (toolbar Pan button; spacebar-pan also routes activeTool to "pan"),
	//   which shows the grab hand.
	const getDefaultCursor = () => {
		if (!isEditMode) return "grab";
		return useAdminCanvasStore.getState().activeTool === "pan" ? "grab" : "default";
	};

	// Left-click pans in viewer mode, and in admin mode whenever the Pan
	// tool is armed (toolbar toggle or held spacebar).
	const shouldLeftClickPan = () =>
		!isEditMode || useAdminCanvasStore.getState().activeTool === "pan";

	// Set initial cursor
	container.style.cursor = getDefaultCursor();

	// Toggling the Pan tool must swap the idle cursor immediately, not on
	// the next pointer event — watch the store while idle.
	const unsubscribeToolCursor = useAdminCanvasStore.subscribe(() => {
		if (phase === "idle" && !spacePressed) {
			container.style.cursor = getDefaultCursor();
		}
	});

	const stopInertia = () => {
		if (inertiaRaf) {
			cancelAnimationFrame(inertiaRaf);
			inertiaRaf = 0;
		}
	};

	const stopZoomGlide = () => {
		if (zoomRaf) {
			cancelAnimationFrame(zoomRaf);
			zoomRaf = 0;
		}
		zoomTarget = null;
	};

	// One eased step toward the zoom target, keeping the anchor point fixed
	// under the cursor. Re-schedules itself until converged.
	const stepZoom = () => {
		zoomRaf = 0;
		if (zoomTarget === null) return;

		const currentScale = viewport.scale.x;
		const remaining = zoomTarget - currentScale;
		const done = Math.abs(remaining) < 0.001;
		const newScale = done ? zoomTarget : currentScale + remaining * ZOOM_SMOOTHING;

		// World position under the anchor before this step
		const worldX = (zoomAnchor.x - viewport.position.x) / currentScale;
		const worldY = (zoomAnchor.y - viewport.position.y) / currentScale;

		viewport.scale.set(newScale);

		// Adjust position to keep the anchor over the same world point
		viewport.position.x = zoomAnchor.x - worldX * newScale;
		viewport.position.y = zoomAnchor.y - worldY * newScale;

		if (done) {
			zoomTarget = null;
		} else {
			zoomRaf = requestAnimationFrame(stepZoom);
		}
	};

	// Wheel handler for zoom — updates the target; the RAF loop does the motion
	const handleWheel = (e: WheelEvent) => {
		e.preventDefault();
		e.stopPropagation();
		stopInertia();

		const rect = container.getBoundingClientRect();
		zoomAnchor = { x: e.clientX - rect.left, y: e.clientY - rect.top };

		const base = zoomTarget ?? viewport.scale.x;
		const factor = e.deltaY < 0 ? ZOOM_STEP : 1 / ZOOM_STEP;
		zoomTarget = Math.min(MAX_SCALE, Math.max(MIN_SCALE, base * factor));

		if (!zoomRaf) {
			zoomRaf = requestAnimationFrame(stepZoom);
		}
	};

	// Momentum glide after a pan release
	const stepInertia = () => {
		inertiaRaf = 0;
		velocity.x *= PAN_FRICTION;
		velocity.y *= PAN_FRICTION;
		if (Math.hypot(velocity.x, velocity.y) < PAN_MIN_SPEED) return;

		viewport.position.x += velocity.x;
		viewport.position.y += velocity.y;
		inertiaRaf = requestAnimationFrame(stepInertia);
	};

	const containerPoint = (e: PointerEvent) => {
		const rect = container.getBoundingClientRect();
		return { x: e.clientX - rect.left, y: e.clientY - rect.top };
	};

	const beginPinch = () => {
		const [a, b] = [...pointers.entries()];
		if (!a || !b) return;
		stopInertia();
		stopZoomGlide();
		cancelTapCandidate();
		phase = "pinch";
		panPointerId = null;
		velocity = { x: 0, y: 0 };
		pinch = {
			ids: [a[0], b[0]],
			startDist: Math.hypot(b[1].x - a[1].x, b[1].y - a[1].y),
			startScale: viewport.scale.x,
			prevMid: { x: (a[1].x + b[1].x) / 2, y: (a[1].y + b[1].y) / 2 },
		};
	};

	const stepPinch = () => {
		if (!pinch) return;
		const p1 = pointers.get(pinch.ids[0]);
		const p2 = pointers.get(pinch.ids[1]);
		if (!p1 || !p2) return;

		const newDist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
		const newMid = { x: (p1.x + p2.x) / 2, y: (p1.y + p2.y) / 2 };
		if (pinch.startDist <= 0) return;

		const newScale = Math.min(
			MAX_SCALE,
			Math.max(MIN_SCALE, (pinch.startScale * newDist) / pinch.startDist),
		);

		// Same opaque-vector anchor math as stepZoom — rotation/pivot-safe.
		// Zoom about the CURRENT midpoint, then pan by the midpoint's travel,
		// in one position write.
		const currentScale = viewport.scale.x;
		const worldX = (pinch.prevMid.x - viewport.position.x) / currentScale;
		const worldY = (pinch.prevMid.y - viewport.position.y) / currentScale;

		viewport.scale.set(newScale);
		viewport.position.x = newMid.x - worldX * newScale;
		viewport.position.y = newMid.y - worldY * newScale;

		pinch.prevMid = newMid;
	};

	// Shared pan step for mouse + touch (delta pan + velocity blend)
	const stepPan = (clientX: number, clientY: number) => {
		const dx = clientX - lastPosition.x;
		const dy = clientY - lastPosition.y;

		viewport.position.x += dx;
		viewport.position.y += dy;

		// Blend recent movement into a per-frame velocity estimate (normalized
		// to ~60fps frames) so jittery pointer events don't spike the glide.
		const now = performance.now();
		const dt = now - lastMoveTime;
		if (dt > 0 && dt < 100) {
			const frameScale = 16.7 / dt;
			velocity = {
				x: velocity.x * 0.2 + dx * frameScale * 0.8,
				y: velocity.y * 0.2 + dy * frameScale * 0.8,
			};
		}
		lastMoveTime = now;

		lastPosition = { x: clientX, y: clientY };
		return Math.hypot(dx, dy);
	};

	const maybeStartMomentum = () => {
		const stale = performance.now() - lastMoveTime > 50;
		if (!stale && Math.hypot(velocity.x, velocity.y) >= PAN_MIN_START_SPEED) {
			inertiaRaf = requestAnimationFrame(stepInertia);
		}
	};

	const handlePointerDown = (e: PointerEvent) => {
		if (e.pointerType === "mouse") {
			// Exact legacy mouse eligibility — zero desktop behavior change.
			if ((e.button === 0 && spacePressed) || e.button === 1) {
				e.preventDefault();
				stopInertia();
				phase = "mousePan";
				velocity = { x: 0, y: 0 };
				lastPosition = { x: e.clientX, y: e.clientY };
				container.style.cursor = "grabbing";
			} else if (e.button === 0 && shouldLeftClickPan()) {
				stopInertia();
				phase = "mousePan";
				velocity = { x: 0, y: 0 };
				lastPosition = { x: e.clientX, y: e.clientY };
				container.style.cursor = "grabbing";
			}
			return;
		}

		// Touch / pen — suppress compatibility mouse events
		e.preventDefault();
		pointers.set(e.pointerId, containerPoint(e));

		if (pointers.size === 1) {
			// Single finger: pan in BOTH modes (no Space key on touch; edit is
			// desktop-only but an admin opening the map on a phone must not get
			// a stuck canvas).
			stopInertia();
			stopZoomGlide();
			phase = "touchPan";
			panPointerId = e.pointerId;
			touchTravel = 0;
			velocity = { x: 0, y: 0 };
			lastPosition = { x: e.clientX, y: e.clientY };
		} else if (pointers.size === 2) {
			beginPinch();
		}
		// >2 pointers: extras are tracked but ignored (pinch keeps its two ids)
	};

	const handlePointerMove = (e: PointerEvent) => {
		if (e.pointerType === "mouse") {
			if (phase !== "mousePan") return;
			stepPan(e.clientX, e.clientY);
			return;
		}

		if (!pointers.has(e.pointerId)) return;
		pointers.set(e.pointerId, containerPoint(e));

		if (phase === "pinch") {
			stepPinch();
			return;
		}

		if (phase === "touchPan" && e.pointerId === panPointerId) {
			touchTravel += stepPan(e.clientX, e.clientY);
			if (touchTravel > TAP_SLOP_PX) {
				cancelTapCandidate();
			}
		}
	};

	const handlePointerUp = (e: PointerEvent) => {
		if (e.pointerType === "mouse") {
			if (phase === "mousePan") {
				maybeStartMomentum();
				phase = "idle";
			}
			container.style.cursor = spacePressed ? "grab" : getDefaultCursor();
			return;
		}

		pointers.delete(e.pointerId);

		if (phase === "pinch") {
			if (pointers.size === 1) {
				// Pinch → pan handoff: re-baseline to the surviving finger so
				// there's no position jump and no phantom flick.
				const [survivorId] = [...pointers.keys()];
				const survivor = pointers.get(survivorId);
				pinch = null;
				phase = "touchPan";
				panPointerId = survivorId;
				touchTravel = TAP_SLOP_PX + 1; // a pinch is never a tap
				velocity = { x: 0, y: 0 };
				if (survivor) {
					const rect = container.getBoundingClientRect();
					lastPosition = { x: survivor.x + rect.left, y: survivor.y + rect.top };
				}
			} else if (pointers.size === 0) {
				pinch = null;
				phase = "idle";
			}
			return;
		}

		if (phase === "touchPan" && e.pointerId === panPointerId) {
			if (touchTravel <= TAP_SLOP_PX) {
				// Clean tap — fire any pending entity selection
				commitTapCandidate();
			} else {
				maybeStartMomentum();
			}
			panPointerId = null;
			phase = pointers.size > 0 ? "touchPan" : "idle";
			if (phase === "touchPan") {
				// Another finger was resting — let it take over the pan
				const [nextId] = [...pointers.keys()];
				panPointerId = nextId;
				const next = pointers.get(nextId);
				if (next) {
					const rect = container.getBoundingClientRect();
					lastPosition = { x: next.x + rect.left, y: next.y + rect.top };
				}
				velocity = { x: 0, y: 0 };
				touchTravel = TAP_SLOP_PX + 1;
			}
		}
	};

	// iOS fires pointercancel on system gestures (notification shade, app
	// switch) mid-pan — hard-reset so the gesture layer never sticks.
	const handlePointerCancel = (e: PointerEvent) => {
		if (e.pointerType === "mouse") {
			phase = "idle";
			container.style.cursor = getDefaultCursor();
			return;
		}
		pointers.delete(e.pointerId);
		cancelTapCandidate();
		pinch = null;
		panPointerId = null;
		phase = "idle";
		velocity = { x: 0, y: 0 };
	};

	// Keyboard handlers for space key
	const handleKeyDown = (e: KeyboardEvent) => {
		// Ignore if typing in an input (keyup stays unguarded so the held
		// state can't stick when focus moves mid-press)
		if (isTextInputTarget(e.target)) return;

		if (e.key === " " || e.code === "Space") {
			e.preventDefault();
			spacePressed = true;
			if (phase === "idle") {
				container.style.cursor = "grab";
			}
		}
	};

	const handleKeyUp = (e: KeyboardEvent) => {
		if (e.key === " " || e.code === "Space") {
			spacePressed = false;
			if (phase === "idle") {
				container.style.cursor = getDefaultCursor();
			}
		}
	};

	// Alt-Tab / focus loss mid-press would otherwise leave spacePressed stuck
	// (next left-click pans instead of selecting) or a mousePan phase alive
	// with no pointerup ever coming.
	const handleWindowBlur = () => {
		spacePressed = false;
		if (phase === "mousePan") {
			phase = "idle";
			velocity = { x: 0, y: 0 };
		}
		container.style.cursor = getDefaultCursor();
	};

	// Add event listeners
	container.addEventListener("wheel", handleWheel, { passive: false });
	container.addEventListener("pointerdown", handlePointerDown);
	window.addEventListener("pointermove", handlePointerMove);
	window.addEventListener("pointerup", handlePointerUp);
	window.addEventListener("pointercancel", handlePointerCancel);
	window.addEventListener("keydown", handleKeyDown);
	window.addEventListener("keyup", handleKeyUp);
	window.addEventListener("blur", handleWindowBlur);

	// Expose a stop handle so programmatic camera ops (fitToContent, panTo,
	// setZoom tweens in canvas-camera.ts) can cancel any in-flight user
	// momentum/glide before taking over — otherwise the map keeps drifting
	// past the fit target after e.g. flick-pan → Zoom to Fit.
	(viewport as ViewportWithUserMotion)._stopUserMotion = () => {
		stopInertia();
		stopZoomGlide();
	};

	// Return cleanup function
	return () => {
		unsubscribeToolCursor();
		stopZoomGlide();
		stopInertia();
		(viewport as ViewportWithUserMotion)._stopUserMotion = undefined;
		container.removeEventListener("wheel", handleWheel);
		container.removeEventListener("pointerdown", handlePointerDown);
		window.removeEventListener("pointermove", handlePointerMove);
		window.removeEventListener("pointerup", handlePointerUp);
		window.removeEventListener("pointercancel", handlePointerCancel);
		window.removeEventListener("keydown", handleKeyDown);
		window.removeEventListener("keyup", handleKeyUp);
		window.removeEventListener("blur", handleWindowBlur);
		// Reset cursor on cleanup
		container.style.cursor = "default";
	};
}
