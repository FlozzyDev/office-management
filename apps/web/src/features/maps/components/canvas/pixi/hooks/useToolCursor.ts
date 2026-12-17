import type { RefObject } from "react";
import { useEffect } from "react";
import { type CanvasTool, useAdminCanvasStore } from "../../../../store/admin-canvas-store";
import { useFoundationEditStore } from "../../../../store/foundation-edit-store";
import type { SectionTool } from "../../../../store/section-edit-store";

const PEN_CURSOR = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><path d='M6 26L10 14 22 6l2 2-8 12-10 6z' fill='%233b82f6' stroke='white' stroke-width='2'/><circle cx='7' cy='25' r='3' fill='white'/></svg>") 6 26, crosshair`;
// Wall pens are visually distinct per drawing mode so the user always knows
// which wall type the next click will create (the mode is bound to the
// Exterior/Interior L2 tab, which is easy to lose track of). Same pen glyph,
// different color + a wall-thickness bar under the tip: dark walnut + thick
// bar for exterior, sage + thin bar for interior. Mirrored by ActiveToolPill.
const EXTERIOR_PEN_CURSOR = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><rect x='15' y='24' width='16' height='6' rx='1' fill='%237A5C3E' stroke='white' stroke-width='1.5'/><path d='M6 26L10 14 22 6l2 2-8 12-10 6z' fill='%237A5C3E' stroke='white' stroke-width='2'/><circle cx='7' cy='25' r='3' fill='white'/></svg>") 6 26, crosshair`;
const INTERIOR_PEN_CURSOR = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><rect x='15' y='26.5' width='16' height='3' rx='1' fill='%235C9069' stroke='white' stroke-width='1.5'/><path d='M6 26L10 14 22 6l2 2-8 12-10 6z' fill='%235C9069' stroke='white' stroke-width='2'/><circle cx='7' cy='25' r='3' fill='white'/></svg>") 6 26, crosshair`;
const FILL_CURSOR = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><path d='M10 12l4 14h8l4-14z' fill='%2310b981' stroke='white' stroke-width='2'/><path d='M14 12V6h8v6' fill='none' stroke='%2310b981' stroke-width='3'/><path d='M6 26l4-6' stroke='%2310b981' stroke-width='3' stroke-linecap='round'/></svg>") 6 26, crosshair`;
const DOOR_CURSOR = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><rect x='10' y='4' width='12' height='24' rx='1' fill='%23f59e0b' stroke='white' stroke-width='2'/><circle cx='19' cy='16' r='2' fill='white'/></svg>") 16 16, crosshair`;
const WINDOW_CURSOR = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><rect x='6' y='8' width='20' height='16' rx='1.5' fill='%23b8d4e8' stroke='%235b7fa6' stroke-width='2'/><line x1='16' y1='9' x2='16' y2='23' stroke='%235b7fa6' stroke-width='1.5'/><line x1='7' y1='16' x2='25' y2='16' stroke='%235b7fa6' stroke-width='1.5'/></svg>") 16 16, crosshair`;
// Label tool: a text "A+" insert cursor — a sage capital A with a small plus,
// signalling "click to drop a new text label here".
const LABEL_CURSOR = `url("data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='32' height='32' viewBox='0 0 32 32'><text x='4' y='24' font-family='sans-serif' font-size='22' font-weight='700' fill='%235c9069' stroke='white' stroke-width='0.75'>A</text><path d='M23 6v8M19 10h8' stroke='%235c9069' stroke-width='2.5' stroke-linecap='round'/></svg>") 6 22, text`;

/**
 * Determines which tool cursor should be active.
 * Returns null when no tool cursor should be forced (default/pan cursors apply).
 */
function getToolCursor(
	isEditMode: boolean,
	activeSectionTool: SectionTool | CanvasTool,
	wallPenMode: "exterior" | "interior" | null,
): string | null {
	if (!isEditMode) return null;
	if (activeSectionTool === "pen") {
		if (wallPenMode === "exterior") return EXTERIOR_PEN_CURSOR;
		if (wallPenMode === "interior") return INTERIOR_PEN_CURSOR;
		return PEN_CURSOR;
	}
	if (activeSectionTool === "fill") return FILL_CURSOR;
	if (activeSectionTool === "door") return DOOR_CURSOR;
	if (activeSectionTool === "window") return WINDOW_CURSOR;
	if (activeSectionTool === "label") return LABEL_CURSOR;
	if (activeSectionTool === "shape") return "crosshair";
	return null;
}

/**
 * Manages cursor style for admin tools (pen/fill/door/window/label).
 *
 * This hook is deliberately STATELESS about the spacebar: space-pan flips
 * `activeTool` to "pan" (useCanvasInteraction's startSpacePan), which zeroes
 * `getToolCursor` via the deps and removes the forced cursor — pan/zoom's
 * grab cursor then shows through. On space release the tool is restored and
 * the effect re-arms. A previous version ALSO tracked the held spacebar in a
 * ref here, which had a fatal flaw: the tool flip to "pan" tears down this
 * effect's listeners BEFORE the space keyup arrives, so the ref stayed stuck
 * `true` forever and cursor enforcement silently died until a full remount
 * (the "pen cursor turns into an arrow mid-draw" bug). Do not reintroduce
 * held-key state in this hook — derive everything from the tool state.
 *
 * Enforcement is event-driven: PixiJS's EventSystem only rewrites the canvas
 * cursor in response to pointer activity, so re-asserting the tool cursor on
 * the same pointer events keeps it pinned without polling. Late canvas
 * mounting is covered too — the first pointer event over the container
 * re-applies once the canvas exists.
 */
export function useToolCursor(
	containerRef: RefObject<HTMLDivElement | null>,
	isEditMode: boolean,
	activeSectionTool: SectionTool | CanvasTool,
): string | undefined {
	// The wall pen renders a per-mode cursor, but ONLY while foundation edit
	// mode is on (walls Exterior/Interior tabs) — the same "pen" tool on the
	// Areas and Filler tabs keeps the neutral pen cursor.
	const wallDrawingMode = useAdminCanvasStore((s) => s.wallDrawingMode);
	const isFoundationEditMode = useFoundationEditStore((s) => s.isFoundationEditMode);
	const wallPenMode = isFoundationEditMode ? wallDrawingMode : null;

	useEffect(() => {
		const toolCursor = getToolCursor(isEditMode, activeSectionTool, wallPenMode);
		if (!toolCursor) return;
		const container = containerRef.current;
		if (!container) return;

		const enforce = () => {
			const canvas = container.querySelector("canvas");
			if (!canvas) return;
			if (canvas.style.cursor !== toolCursor) {
				canvas.style.setProperty("cursor", toolCursor, "important");
			}
		};

		// Apply immediately (no-op if PIXI hasn't mounted the canvas yet)
		enforce();

		container.addEventListener("pointermove", enforce);
		container.addEventListener("pointerdown", enforce);
		container.addEventListener("pointerup", enforce);

		return () => {
			container.removeEventListener("pointermove", enforce);
			container.removeEventListener("pointerdown", enforce);
			container.removeEventListener("pointerup", enforce);
			const canvas = container.querySelector("canvas");
			if (canvas) canvas.style.removeProperty("cursor");
		};
	}, [isEditMode, activeSectionTool, wallPenMode, containerRef]);

	return getToolCursor(isEditMode, activeSectionTool, wallPenMode) ?? undefined;
}
