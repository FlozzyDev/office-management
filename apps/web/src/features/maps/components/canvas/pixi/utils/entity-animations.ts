/**
 * Entity Micro-Animations — shared scale/alpha tweens for canvas entities.
 *
 * RAF-driven, matching the renderers' on-demand rendering model (no global
 * ticker subscription). Each container gets at most one active scale
 * animation: starting a new one cancels the previous, and drag-effects
 * cancels before taking direct control of `container.scale`.
 */

import type * as PIXI from "pixi.js";

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

// Overshoot ease — scales past 100% then settles back. This is the marketing
// sandbox's "satisfying click" (cubic-bezier(0.2, 1.3, 0.5, 1)) equivalent.
const easeOutBack = (t: number) => {
	const c1 = 1.70158;
	const c3 = c1 + 1;
	return 1 + c3 * (t - 1) ** 3 + c1 * (t - 1) ** 2;
};

type AnimatedContainer = PIXI.Container & { _scaleAnimRaf?: number };

/** Cancel any in-flight scale animation on the container. */
export function cancelScaleAnimation(container: PIXI.Container): void {
	const c = container as AnimatedContainer;
	if (c._scaleAnimRaf) {
		cancelAnimationFrame(c._scaleAnimRaf);
		c._scaleAnimRaf = 0;
		// popIn is the only animation that touches alpha. If it's interrupted
		// mid-fade (e.g. the cursor hovers the just-placed entity, starting a
		// hover tween), the entity would be stranded semi/fully transparent —
		// entities are always fully opaque outside the pop window.
		if (!c.destroyed && c.alpha !== 1) {
			c.alpha = 1;
		}
	}
}

/**
 * Tween a container's uniform scale toward `toScale`.
 * Cancels any previous scale animation on the same container.
 */
export function animateScale(
	container: PIXI.Container,
	toScale: number,
	duration: number,
	ease: (t: number) => number = easeOutCubic,
): void {
	const c = container as AnimatedContainer;
	cancelScaleAnimation(c);
	const from = c.scale.x;
	if (from === toScale) return;
	const start = performance.now();

	const step = (now: number) => {
		if (c.destroyed) return;
		const t = Math.min((now - start) / duration, 1);
		c.scale.set(from + (toScale - from) * ease(t));
		c._scaleAnimRaf = t < 1 ? requestAnimationFrame(step) : 0;
	};
	c._scaleAnimRaf = requestAnimationFrame(step);
}

/**
 * Placement pop: scale 0.2 → 1 with overshoot + quick alpha fade-in.
 * Used when a user places a new entity (not on bulk initial renders).
 */
export function popIn(container: PIXI.Container, duration = 400): void {
	const c = container as AnimatedContainer;
	cancelScaleAnimation(c);
	c.scale.set(0.2);
	c.alpha = 0;
	const start = performance.now();

	const step = (now: number) => {
		if (c.destroyed) return;
		const t = Math.min((now - start) / duration, 1);
		if (t >= 1) {
			c.scale.set(1);
			c.alpha = 1;
			c._scaleAnimRaf = 0;
			return;
		}
		c.scale.set(0.2 + 0.8 * easeOutBack(t));
		// Fade in fully over the first third so the overshoot reads clearly.
		c.alpha = Math.min(1, t * 3);
		c._scaleAnimRaf = requestAnimationFrame(step);
	};
	c._scaleAnimRaf = requestAnimationFrame(step);
}

/** Hover lift target scale — subtle "the canvas is alive" cue. */
export const HOVER_SCALE = 1.04;

/** Gentle scale up on hover-in, back to 1 on hover-out. */
export function animateHoverScale(container: PIXI.Container, hovered: boolean): void {
	animateScale(container, hovered ? HOVER_SCALE : 1, 130);
}
