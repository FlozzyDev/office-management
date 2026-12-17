/**
 * Dust poof — the little puff that sells placements, drops, and deletions.
 *
 * One self-contained RAF per poof (popIn pattern — no ticker, ADR 0005):
 * a handful of warm dust circles drift radially outward, growing and fading
 * over ~350ms, then the whole puff destroys itself. Spawns on the effects
 * layer (utils/effects-layer.ts); silently no-ops when the layer isn't
 * registered or the user prefers reduced motion.
 */

import { prefersReducedMotion } from "@/lib/utils";
import * as PIXI from "pixi.js";
import { getEffectsLayer } from "./effects-layer";

const DUST_COLORS = [0xd8d0bd, 0xcbc4b4, 0xe3ddd1];
const POOF_DURATION_MS = 350;

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * Spawn a dust poof at a world position.
 * `size` scales the puff to the entity footprint (world px, e.g. max(w, h)).
 */
export function spawnPoof(x: number, y: number, size = 48): void {
	if (prefersReducedMotion()) return;
	const layer = getEffectsLayer();
	if (!layer) return;

	const puff = new PIXI.Container();
	puff.label = "poof";
	puff.position.set(x, y);
	puff.eventMode = "none";
	layer.addChild(puff);

	// Particle count/scale tuned for subtlety — a puff, not an explosion.
	const count = 7;
	const baseRadius = Math.max(4, Math.min(14, size * 0.12));
	const drift = Math.max(10, Math.min(36, size * 0.35));

	const particles: Array<{
		g: PIXI.Graphics;
		dirX: number;
		dirY: number;
		radius: number;
		dist: number;
	}> = [];

	for (let i = 0; i < count; i++) {
		const g = new PIXI.Graphics();
		g.eventMode = "none";
		// Deterministic-ish spread with slight jitter — angle around the circle
		const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6;
		const radius = baseRadius * (0.7 + Math.random() * 0.6);
		const dist = drift * (0.6 + Math.random() * 0.6);
		g.circle(0, 0, radius);
		g.fill({ color: DUST_COLORS[i % DUST_COLORS.length] });
		puff.addChild(g);
		particles.push({ g, dirX: Math.cos(angle), dirY: Math.sin(angle), radius, dist });
	}

	const start = performance.now();
	const step = (now: number) => {
		if (puff.destroyed) return;
		const t = Math.min((now - start) / POOF_DURATION_MS, 1);
		if (t >= 1) {
			puff.parent?.removeChild(puff);
			puff.destroy({ children: true });
			return;
		}
		const eased = easeOutCubic(t);
		for (const p of particles) {
			p.g.position.set(p.dirX * p.dist * eased, p.dirY * p.dist * eased - size * 0.08 * eased);
			p.g.scale.set(1 + eased * 0.8);
			p.g.alpha = 0.5 * (1 - eased);
		}
		requestAnimationFrame(step);
	};
	requestAnimationFrame(step);
}
