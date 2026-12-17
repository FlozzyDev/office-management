import type { Container } from "pixi.js";

/**
 * Remove and destroy all children of a container.
 * Prevents GPU memory leaks from orphaned Graphics/Text objects.
 *
 * Each child is destroyed with `children: true` (recursive) but
 * `texture: false` to avoid destroying shared/cached textures.
 */
export function clearContainer(container: Container): void {
	// Snapshot first: child.destroy() removes the child from its parent,
	// splicing container.children mid-iteration — a live for…of would skip
	// every other child and leak their GPU resources via the bare
	// removeChildren() below.
	for (const child of [...container.children]) {
		child.destroy({ children: true, texture: false });
	}
	container.removeChildren();
}
