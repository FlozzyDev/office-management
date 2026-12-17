import {
	type FoundationNode,
	placeOnWall,
	resolveDoorLength,
	snapToNearestWall,
} from "@app/map-core";
import { useCallback, useRef } from "react";
import { getFloorMetrics } from "../floor-metrics";
import { getWallMidpointReach } from "../../../../store/admin-canvas-store";
import { useDoorEditStore } from "../../../../store/door-edit-store";
import type { SectionTool } from "../../../../store/section-edit-store";
import { useSelectionStore } from "../../../../store/selection-store";
import type { DoorPreviewState } from "../renderers/door-preview";
import { hitTestDoors } from "@app/map-core";
import { getDraft } from "../../../../store/map-draft-store";

// ── Types ──────────────────────────────────────────────────────────────

interface UseDoorInteractionParams {
	isEditMode: boolean;
	activeSectionTool: SectionTool;
	foundation: FoundationNode | null;
	getWorldPosition: (clientX: number, clientY: number) => { x: number; y: number } | null;
}

export interface UseDoorInteractionReturn {
	handleDoorPointerDown: (e: PointerEvent) => boolean;
	handleDoorPointerMove: (e: PointerEvent) => void;
	handleDoorPointerUp: () => void;
	/**
	 * Pure helper that computes a hover-preview footprint for the door tool.
	 * Returns null when:
	 *   - not in admin mode / wrong tool / no foundation
	 *   - the cursor is not within snap range of any wall
	 *   - the cursor is hovering an existing door (the doors renderer shows
	 *     a delete X icon in that case, so the footprint is suppressed)
	 */
	computeDoorHoverPreview: (worldPos: {
		x: number;
		y: number;
	}) => DoorPreviewState | null;
}

// ── Hook ───────────────────────────────────────────────────────────────

export function useDoorInteraction({
	isEditMode,
	activeSectionTool,
	foundation,
	getWorldPosition,
}: UseDoorInteractionParams): UseDoorInteractionReturn {
	const dragStateRef = useRef<{
		doorId: string;
		originalX: number;
		originalY: number;
		originalWallType: "exterior" | "interior";
		/** One history snapshot per gesture, taken right BEFORE the first move
		 *  (snapshotting on release, after the move, made the first undo a no-op
		 *  and lost the pre-drag position). */
		historyPushed: boolean;
	} | null>(null);

	const handleDoorPointerDown = useCallback(
		(e: PointerEvent): boolean => {
			if (!isEditMode || !foundation) return false;

			const worldPos = getWorldPosition(e.clientX, e.clientY);
			if (!worldPos) return false;

			const { doors } = getDraft();

			const { addDoor, removeDoor, pushHistory } = useDoorEditStore.getState();

			const metrics = getFloorMetrics();
			// A new door gets the default length.
			const doorLen = metrics.doorLength.default;

			if (activeSectionTool === "door") {
				// Door tool: toggle behavior.
				const hitDoorId = hitTestDoors(worldPos, doors.values(), foundation, metrics);
				if (hitDoorId) {
					// Click existing door = delete it
					pushHistory();
					removeDoor(hitDoorId);
					return true;
				}

				// Click on wall = place new door. The snap
				// result already carries the edge type — stamp it onto the
				// new door so the renderer picks the right thickness.
				const snap = snapToNearestWall(worldPos, foundation);
				if (snap) {
					const placed = placeOnWall(snap, doorLen / 2, getWallMidpointReach());
					addDoor(placed.x, placed.y, snap.edgeType);
					return true;
				}
				return false;
			}

			if (activeSectionTool === "select") {
				// Doors are only interactive in select mode when door edit mode is active
				const { isDoorEditMode } = useDoorEditStore.getState();
				if (!isDoorEditMode) return false;

				const hitDoorId = hitTestDoors(worldPos, doors.values(), foundation, metrics);
				if (hitDoorId) {
					useSelectionStore.getState().select({ type: "door", doorId: hitDoorId });
					const door = doors.get(hitDoorId);
					if (door) {
						dragStateRef.current = {
							doorId: hitDoorId,
							originalX: door.x,
							originalY: door.y,
							originalWallType: door.wallType,
							historyPushed: false,
						};
					}
					return true;
				}
				return false;
			}

			return false;
		},
		[isEditMode, activeSectionTool, foundation, getWorldPosition],
	);

	const handleDoorPointerMove = useCallback(
		(e: PointerEvent): void => {
			const dragState = dragStateRef.current;
			if (!dragState || !foundation) return;

			const worldPos = getWorldPosition(e.clientX, e.clientY);
			if (!worldPos) return;

			// Slide along the nearest wall during drag. Re-stamp
			// wallType from the snap so the renderer width updates live as
			// the door drags from an exterior to an interior wall.
			const snap = snapToNearestWall(worldPos, foundation);
			if (snap) {
				const store = useDoorEditStore.getState();
				const door = getDraft().doors.get(dragState.doorId);
				const doorLen = resolveDoorLength(getFloorMetrics(), door);
				const placed = placeOnWall(snap, doorLen / 2, getWallMidpointReach());
				if (door && door.x === placed.x && door.y === placed.y && door.wallType === snap.edgeType) {
					return;
				}
				if (!dragState.historyPushed) {
					store.pushHistory();
					dragState.historyPushed = true;
				}
				store.updateDoorPosition(dragState.doorId, placed.x, placed.y, snap.edgeType);
			}
		},
		[foundation, getWorldPosition],
	);

	const handleDoorPointerUp = useCallback((): void => {
		if (!dragStateRef.current || !foundation) {
			dragStateRef.current = null;
			return;
		}

		const { doorId, originalX, originalY, originalWallType } = dragStateRef.current;
		const store = useDoorEditStore.getState();
		const door = getDraft().doors.get(doorId);

		if (door) {
			// Check if final position is on a wall
			const snap = snapToNearestWall({ x: door.x, y: door.y }, foundation);
			if (snap) {
				// Valid position — settle on the placed point and stamp
				// the verified wallType from the final snap. History was
				// pushed before the first move.
				const doorLen = resolveDoorLength(getFloorMetrics(), door);
				const placed = placeOnWall(snap, doorLen / 2, getWallMidpointReach());
				store.updateDoorPosition(doorId, placed.x, placed.y, snap.edgeType);
			} else {
				// No wall nearby — revert to original position AND original
				// wall type so the door snaps back to its pre-drag state.
				store.updateDoorPosition(doorId, originalX, originalY, originalWallType);
			}
		}

		dragStateRef.current = null;
	}, [foundation]);

	const computeDoorHoverPreview = useCallback(
		(worldPos: { x: number; y: number }): DoorPreviewState | null => {
			if (!isEditMode || !foundation) return null;
			if (activeSectionTool !== "door") return null;

			const { doors } = getDraft();
			const metrics = getFloorMetrics();
			const doorLen = metrics.doorLength.default;

			// Suppress footprint when over an existing door — the doors renderer
			// shows the delete X icon there instead.
			const hitDoorId = hitTestDoors(worldPos, doors.values(), foundation, metrics);
			if (hitDoorId) return null;

			const snap = snapToNearestWall(worldPos, foundation);
			if (!snap) return null;

			const placed = placeOnWall(snap, doorLen / 2, getWallMidpointReach());

			// Preview thickness follows the wall edge type, like the placed door.
			const doorWidth = metrics.wallThickness[snap.edgeType];

			return {
				centerX: placed.x,
				centerY: placed.y,
				wallAngle: snap.wallAngle,
				doorLengthPx: doorLen,
				doorWidth,
			};
		},
		[isEditMode, activeSectionTool, foundation],
	);

	return {
		handleDoorPointerDown,
		handleDoorPointerMove,
		handleDoorPointerUp,
		computeDoorHoverPreview,
	};
}
