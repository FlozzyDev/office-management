/**
 * Starfield Renderer
 *
 * Cartoony night sky behind the map: twinkling star dots + a few 4-point
 * sparkles, with an occasional shooting star streaking across the upper sky.
 *
 * SCREEN-SPACE, not world-space: the container is a stage-level sibling
 * BELOW the pan/zoom viewport, so panning/zooming the map never smears or
 * scales the sky — the building reads as floating on the night.
 *
 * Driven by the same `nightFactor` as the night veil (useDynamicShadows):
 * the layer's alpha IS the night factor, so stars fade in through twilight
 * with the exact easing the rest of the night look uses. Zero cost during
 * the day — the twinkle RAF only runs while the layer is visible.
 *
 * Reduced motion: stars render statically (no twinkle loop, no shooting
 * stars); the twilight alpha fade still applies via the 1 Hz shadow clock.
 */

import { prefersReducedMotion } from "@/lib/utils";
import * as PIXI from "pixi.js";

// ─── Tuning Knobs ───────────────────────────────────────────────────────────

/** Small round stars. */
const DOT_COUNT = 110;
/** 4-point cartoon sparkles sprinkled between the dots. */
const SPARKLE_COUNT = 14;
/** COZY-warm star palette — warm white, pale gold, soft moon-blue. */
const STAR_TINTS = [0xfff6e3, 0xfff6e3, 0xf5dfa8, 0xdce6f5];
/** Twinkle speed range (radians/second of the alpha sine). */
const TWINKLE_SPEED_MIN = 0.4;
const TWINKLE_SPEED_MAX = 1.3;
/** Shooting star cadence — randomized so it never reads as a loop. */
const SHOOTING_DELAY_MIN_MS = 20_000;
const SHOOTING_DELAY_MAX_MS = 45_000;
const SHOOTING_DURATION_MS = 1_100;
/** Streak geometry (screen px). */
const SHOOTING_TAIL_LEN = 90;

// ─── Module State ───────────────────────────────────────────────────────────

interface StarData {
	sprite: PIXI.Sprite;
	/** Normalized screen position (fractions) — reapplied on resize. */
	fx: number;
	fy: number;
	baseAlpha: number;
	baseScale: number;
	phase: number;
	speed: number;
}

interface ShootingStar {
	g: PIXI.Graphics;
	startX: number;
	startY: number;
	dx: number;
	dy: number;
	startedAt: number;
}

let app: PIXI.Application | null = null;
let container: PIXI.Container | null = null;
let stars: StarData[] = [];
let dotTexture: PIXI.Texture | null = null;
let sparkleTexture: PIXI.Texture | null = null;
let rafId = 0;
let lastW = -1;
let lastH = -1;
let shooting: ShootingStar | null = null;
let shootingNextAt = 0;

function scheduleNextShootingStar(now: number): void {
	shootingNextAt =
		now + SHOOTING_DELAY_MIN_MS + Math.random() * (SHOOTING_DELAY_MAX_MS - SHOOTING_DELAY_MIN_MS);
}

// ─── Textures ───────────────────────────────────────────────────────────────

function buildTextures(renderer: PIXI.Renderer): void {
	const dot = new PIXI.Graphics();
	dot.circle(4, 4, 3);
	dot.fill({ color: 0xffffff });
	dotTexture = renderer.generateTexture(dot);
	dot.destroy();

	// 4-point sparkle: a squashed diamond star (the cartoony one).
	const s = new PIXI.Graphics();
	const R = 7; // long points
	const r = 2; // waist
	s.poly([
		R,
		0,
		R + r * 0.6,
		R - r * 0.6,
		2 * R,
		R,
		R + r * 0.6,
		R + r * 0.6,
		R,
		2 * R,
		R - r * 0.6,
		R + r * 0.6,
		0,
		R,
		R - r * 0.6,
		R - r * 0.6,
	]);
	s.fill({ color: 0xffffff });
	sparkleTexture = renderer.generateTexture(s);
	s.destroy();
}

// ─── Layout & Animation ─────────────────────────────────────────────────────

function applyLayout(): void {
	if (!app || !container) return;
	const w = app.renderer.width / app.renderer.resolution;
	const h = app.renderer.height / app.renderer.resolution;
	if (w === lastW && h === lastH) return;
	lastW = w;
	lastH = h;
	for (const star of stars) {
		star.sprite.x = star.fx * w;
		star.sprite.y = star.fy * h;
	}
}

function updateShootingStar(now: number): void {
	if (!container) return;

	if (!shooting) {
		if (now >= shootingNextAt && lastW > 0) {
			const g = new PIXI.Graphics();
			g.label = "shooting_star";
			container.addChild(g);
			shooting = {
				g,
				startX: (0.1 + Math.random() * 0.55) * lastW,
				startY: (0.04 + Math.random() * 0.28) * lastH,
				dx: (0.22 + Math.random() * 0.16) * lastW,
				dy: (0.1 + Math.random() * 0.1) * lastH,
				startedAt: now,
			};
		}
		return;
	}

	const p = (now - shooting.startedAt) / SHOOTING_DURATION_MS;
	if (p >= 1) {
		shooting.g.destroy();
		shooting = null;
		scheduleNextShootingStar(now);
		return;
	}

	const headX = shooting.startX + shooting.dx * p;
	const headY = shooting.startY + shooting.dy * p;
	const len = Math.hypot(shooting.dx, shooting.dy);
	const tailX = headX - (shooting.dx / len) * SHOOTING_TAIL_LEN * Math.min(1, p * 3);
	const tailY = headY - (shooting.dy / len) * SHOOTING_TAIL_LEN * Math.min(1, p * 3);
	// Fade in fast, fade out slow: sin(pi * p) does both in one curve.
	const alpha = Math.sin(Math.PI * p);

	const g = shooting.g;
	g.clear();
	g.moveTo(tailX, tailY);
	g.lineTo(headX, headY);
	g.stroke({ color: 0xfff6e3, width: 2, alpha: alpha * 0.7 });
	g.circle(headX, headY, 2.6);
	g.fill({ color: 0xffffff, alpha });
}

function tick(): void {
	rafId = 0;
	if (!container || !container.visible) return;

	const now = performance.now();
	applyLayout();

	const t = now / 1000;
	for (const star of stars) {
		star.sprite.alpha = star.baseAlpha * (0.55 + 0.45 * Math.sin(t * star.speed + star.phase));
	}

	updateShootingStar(now);
	rafId = requestAnimationFrame(tick);
}

function startLoop(): void {
	if (rafId || prefersReducedMotion()) return;
	if (shootingNextAt === 0) scheduleNextShootingStar(performance.now());
	rafId = requestAnimationFrame(tick);
}

function stopLoop(): void {
	if (rafId) {
		cancelAnimationFrame(rafId);
		rafId = 0;
	}
	if (shooting) {
		shooting.g.destroy();
		shooting = null;
	}
}

// ─── Public API ─────────────────────────────────────────────────────────────

/**
 * Create (or return) the screen-space starfield container. Caller adds it to
 * the STAGE below the viewport. Idempotent per app instance.
 */
export function initStarfield(pixiApp: PIXI.Application): PIXI.Container {
	if (container && !container.destroyed && app === pixiApp) return container;

	app = pixiApp;
	container = new PIXI.Container();
	container.label = "starfield";
	container.eventMode = "none";
	container.visible = false;
	container.alpha = 0;

	buildTextures(pixiApp.renderer);
	stars = [];
	lastW = -1;
	lastH = -1;

	const total = DOT_COUNT + SPARKLE_COUNT;
	for (let i = 0; i < total; i++) {
		const isSparkle = i >= DOT_COUNT;
		const texture = isSparkle ? sparkleTexture : dotTexture;
		if (!texture) continue;
		const sprite = new PIXI.Sprite(texture);
		sprite.anchor.set(0.5);
		sprite.tint = STAR_TINTS[Math.floor(Math.random() * STAR_TINTS.length)];
		// Three dot size tiers; sparkles get their own gentle range.
		const baseScale = isSparkle
			? 0.7 + Math.random() * 0.5
			: [0.5, 0.75, 1.05][Math.floor(Math.random() * 3)];
		sprite.scale.set(baseScale);
		const star: StarData = {
			sprite,
			fx: Math.random(),
			fy: Math.random(),
			baseAlpha: 0.45 + Math.random() * 0.55,
			baseScale,
			phase: Math.random() * Math.PI * 2,
			speed: TWINKLE_SPEED_MIN + Math.random() * (TWINKLE_SPEED_MAX - TWINKLE_SPEED_MIN),
		};
		sprite.alpha = star.baseAlpha;
		stars.push(star);
		container.addChild(sprite);
	}

	return container;
}

/**
 * Drive the sky from the night factor (0 = day, 1 = night). Called once per
 * shadow-clock tick by useDynamicShadows — the twinkle loop itself runs at
 * RAF rate while visible. Passing 0 hides the layer and stops all animation.
 */
export function setStarfieldNightFactor(nightFactor: number): void {
	if (!container || container.destroyed) return;
	const visible = nightFactor > 0.001;
	container.alpha = visible ? nightFactor : 0;
	container.visible = visible;
	if (visible) {
		// Reduced motion: no loop, but keep layout fresh (handles resize at
		// the 1 Hz cadence of the shadow clock — good enough for a static sky).
		if (prefersReducedMotion()) {
			applyLayout();
		} else {
			startLoop();
		}
	} else {
		stopLoop();
	}
}

/** Full teardown — called from the PIXI app unmount cleanup. */
export function destroyStarfield(): void {
	stopLoop();
	if (container && !container.destroyed) {
		container.destroy({ children: true });
	}
	container = null;
	app = null;
	stars = [];
	dotTexture?.destroy(true);
	sparkleTexture?.destroy(true);
	dotTexture = null;
	sparkleTexture = null;
	lastW = -1;
	lastH = -1;
	shootingNextAt = 0;
}
