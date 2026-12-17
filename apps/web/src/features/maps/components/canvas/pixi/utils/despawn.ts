/**
 * Despawn animation — shrink + dust poof for deleted entities.
 *
 * Called by the CRUD delete paths BEFORE query invalidation: the removal
 * pass only destroys containers whose ids vanish from data, so the cached
 * container survives exactly until the caller invalidates. The returned
 * promise resolves when the shrink has played (immediately under reduced
 * motion or when no container exists) — callers `await` it before
 * invalidating so the animation isn't cut short.
 */

import { prefersReducedMotion } from "@/lib/utils";
import type * as PIXI from "pixi.js";
import { containerCache as iconContainers } from "../renderers/icons/state";
import { containerCache as labelContainers } from "../renderers/labels/state";
import { containerCache as objectContainers } from "../renderers/objects/state";
import { containerCache as spaceContainers } from "../renderers/spaces/state";
import { animateScale } from "./entity-animations";
import { spawnPoof } from "./poof";

const DESPAWN_MS = 180;

export type DespawnKind = "space" | "icon" | "object" | "label";

function lookupContainer(kind: DespawnKind, id: string): PIXI.Container | undefined {
	switch (kind) {
		case "space":
			return spaceContainers.get(id);
		case "icon":
			return iconContainers.get(id);
		case "object":
			return objectContainers.get(id);
		case "label":
			return labelContainers.get(id);
	}
}

/**
 * Play the shrink + poof for one entity. `withPoof` lets batch deletes cap
 * the number of simultaneous puffs (shrink still plays for every item).
 */
export function playDespawn(kind: DespawnKind, id: string, withPoof = true): Promise<void> {
	if (prefersReducedMotion()) return Promise.resolve();

	const container = lookupContainer(kind, id);
	if (!container || container.destroyed) return Promise.resolve();

	const drawn = (container as PIXI.Container & { _size?: { width: number; height: number } })._size;
	const size = Math.max(drawn?.width ?? 48, drawn?.height ?? 48);

	if (withPoof) {
		spawnPoof(container.position.x, container.position.y, size);
	}
	animateScale(container, 0.01, DESPAWN_MS);

	return new Promise((resolve) => setTimeout(resolve, DESPAWN_MS));
}
