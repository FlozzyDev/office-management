import { entitySize } from "../../components/canvas/pixi/entity-size";
import { useCallback } from "react";
import {
	getAllPositionOverrides as getAllIconPositionOverrides,
	setPositionOverride as setIconPositionOverride,
} from "../../components/canvas/pixi/renderers/icons";
import {
	iconLabelOffsetPreviewOverrides,
	setIconLabelOffsetPreview,
} from "../../components/canvas/pixi/renderers/icons/state";
import {
	getAllPositionOverrides as getAllLabelPositionOverrides,
	setPositionOverride as setLabelPositionOverride,
} from "../../components/canvas/pixi/renderers/labels";
import {
	getAllPositionOverrides as getAllObjectPositionOverrides,
	setPositionOverride as setObjectPositionOverride,
} from "../../components/canvas/pixi/renderers/objects";
import {
	getAllPositionOverrides as getAllSpacePositionOverrides,
	setLabelOffsetPreview,
	setPositionOverride as setSpacePositionOverride,
} from "../../components/canvas/pixi/renderers/spaces";
import { labelOffsetPreviewOverrides } from "../../components/canvas/pixi/renderers/spaces/state";
import { commitOverrides } from "../../lib/draft-overrides";
import { useSelectionStore } from "../../store/selection-store";
import { type AlignDirection, type ItemBounds, alignItems, distributeItems } from "../../utils";
import type { UseAdminModeParams } from "./types";

interface UseAlignmentToolsDeps {
	params: Pick<
		UseAdminModeParams,
		| "selectedItemIds"
		| "selectedItemType"
		| "spaceVisuals"
		| "spaceTemplates"
		| "icons"
		| "iconTemplates"
		| "objects"
		| "objectTemplates"
		| "labels"
		| "defaultLayout"
	>;
}

export function useAlignmentTools({ params }: UseAlignmentToolsDeps) {
	const {
		selectedItemIds,
		selectedItemType,
		spaceVisuals,
		spaceTemplates,
		icons,
		iconTemplates,
		objects,
		objectTemplates,
		labels,
		defaultLayout,
	} = params;

	const getSelectedItemBounds = useCallback((): ItemBounds[] => {
		const bounds: ItemBounds[] = [];

		for (const id of selectedItemIds) {
			if (selectedItemType === "space") {
				const visual = spaceVisuals.find((v) => v.spaceId === id);
				if (visual) {
					const template = visual.templateId ? spaceTemplates.get(visual.templateId) : null;
					const override = getAllSpacePositionOverrides().get(id);
					const size = entitySize(id, visual, template);

					// Read pixel position from override or data
					let x: number;
					let y: number;
					if (override && !Number.isNaN(override.x) && !Number.isNaN(override.y)) {
						x = override.x;
						y = override.y;
					} else {
						const layoutPos = defaultLayout?.positions?.[id];
						x = layoutPos?.x ?? visual.x;
						y = layoutPos?.y ?? visual.y;
					}
					bounds.push({
						id,
						x,
						y,
						width: size.width,
						height: size.height,
					});
				}
			} else if (selectedItemType === "icon") {
				const icon = icons.find((i) => i.id === id);
				if (icon) {
					const template = icon.templateId ? iconTemplates.get(icon.templateId) : null;
					const override = getAllIconPositionOverrides().get(id);
					const layoutPos = defaultLayout?.positions?.[id];
					const x = override?.x ?? layoutPos?.x ?? icon.x;
					const y = override?.y ?? layoutPos?.y ?? icon.y;
					bounds.push({ id, x, y, ...entitySize(id, icon, template) });
				}
			} else if (selectedItemType === "object") {
				const obj = objects.find((o) => o.id === id);
				if (obj) {
					const template = obj.templateId ? objectTemplates.get(obj.templateId) : null;
					const override = getAllObjectPositionOverrides().get(id);
					const layoutPos = defaultLayout?.positions?.[id];
					const x = override?.x ?? layoutPos?.x ?? obj.x;
					const y = override?.y ?? layoutPos?.y ?? obj.y;
					bounds.push({ id, x, y, ...entitySize(id, obj, template) });
				}
			} else if (selectedItemType === "label") {
				const label = labels.find((l) => l.id === id);
				if (label) {
					const override = getAllLabelPositionOverrides().get(id);
					const layoutPos = defaultLayout?.positions?.[id];
					const x = override?.x ?? layoutPos?.x ?? label.x;
					const y = override?.y ?? layoutPos?.y ?? label.y;
					// Labels carry no stored footprint — approximate from the text
					// length + font size so align/distribute have something to work
					// with. Exact bounds aren't critical (labels are freeform).
					const fontSize = label.fontSize ?? 16;
					bounds.push({
						id,
						x,
						y,
						width: Math.max(20, label.text.length * fontSize * 0.6),
						height: fontSize * 1.4,
					});
				}
			}
		}

		return bounds;
	}, [
		selectedItemIds,
		selectedItemType,
		spaceVisuals,
		spaceTemplates,
		icons,
		iconTemplates,
		objects,
		objectTemplates,
		labels,
		defaultLayout?.positions,
	]);

	const applyPositionUpdates = useCallback(
		(newPositions: Array<{ id: string; x: number; y: number }>) => {
			for (const pos of newPositions) {
				if (selectedItemType === "space") {
					const override = getAllSpacePositionOverrides().get(pos.id);
					const layoutPos = defaultLayout?.positions?.[pos.id];
					const visual = spaceVisuals.find((v) => v.spaceId === pos.id);
					const currentRotation =
						override?.rotation ?? layoutPos?.rotation ?? visual?.rotation ?? 0;

					// Store exact pixel position
					setSpacePositionOverride(pos.id, {
						x: pos.x,
						y: pos.y,
						rotation: currentRotation,
					});
				} else if (selectedItemType === "icon") {
					setIconPositionOverride(pos.id, { x: pos.x, y: pos.y });
				} else if (selectedItemType === "object") {
					const override = getAllObjectPositionOverrides().get(pos.id);
					const layoutPos = defaultLayout?.positions?.[pos.id];
					const obj = objects.find((o) => o.id === pos.id);
					const currentRotation = override?.rotation ?? layoutPos?.rotation ?? obj?.rotation ?? 0;
					setObjectPositionOverride(pos.id, {
						x: pos.x,
						y: pos.y,
						rotation: currentRotation,
					});
				} else if (selectedItemType === "label") {
					setLabelPositionOverride(pos.id, { x: pos.x, y: pos.y });
				}
			}
			commitOverrides();
		},
		[selectedItemType, defaultLayout?.positions, spaceVisuals, objects],
	);

	const handleAlign = useCallback(
		(direction: AlignDirection) => {
			if (selectedItemIds.length < 2) return;
			const items = getSelectedItemBounds();
			if (items.length < 2) return;
			const newPositions = alignItems(items, direction);
			applyPositionUpdates(newPositions);
		},
		[selectedItemIds, getSelectedItemBounds, applyPositionUpdates],
	);

	const handleDistribute = useCallback(
		(axis: "horizontal" | "vertical") => {
			if (selectedItemIds.length < 3) return;
			const items = getSelectedItemBounds();
			if (items.length < 3) return;
			const newPositions = distributeItems(items, axis);
			applyPositionUpdates(newPositions);
		},
		[selectedItemIds, getSelectedItemBounds, applyPositionUpdates],
	);

	const handleNudge = useCallback(
		(direction: "up" | "down" | "left" | "right", distance = 1) => {
			const delta = { x: 0, y: 0 };
			switch (direction) {
				case "up":
					delta.y = -distance;
					break;
				case "down":
					delta.y = distance;
					break;
				case "left":
					delta.x = -distance;
					break;
				case "right":
					delta.x = distance;
					break;
			}

			// Label-selected branch — nudge labelOffset by the same 1 / 10 px
			// magnitudes as entity nudge.
			const sel = useSelectionStore.getState().selection;
			if (sel.type === "entityLabel") {
				if (sel.parentKind === "space") {
					const spaceId = sel.id;
					const visual = spaceVisuals.find((v) => v.spaceId === spaceId);
					const currentOffset = labelOffsetPreviewOverrides.get(spaceId) ??
						visual?.labelOffset ?? { dx: 0, dy: 0 };
					setLabelOffsetPreview(spaceId, {
						dx: currentOffset.dx + delta.x,
						dy: currentOffset.dy + delta.y,
					});
				} else {
					const iconId = sel.id;
					const icon = icons.find((i) => i.id === iconId);
					const currentOffset = iconLabelOffsetPreviewOverrides.get(iconId) ??
						icon?.labelOffset ?? { dx: 0, dy: 0 };
					setIconLabelOffsetPreview(iconId, {
						dx: currentOffset.dx + delta.x,
						dy: currentOffset.dy + delta.y,
					});
				}
				commitOverrides();
				return;
			}

			if (selectedItemIds.length === 0) return;

			for (const id of selectedItemIds) {
				if (selectedItemType === "space") {
					const visual = spaceVisuals.find((v) => v.spaceId === id);
					if (visual) {
						const override = getAllSpacePositionOverrides().get(id);
						const layoutPos = defaultLayout?.positions?.[id];
						const currentRotation =
							override?.rotation ?? layoutPos?.rotation ?? visual.rotation ?? 0;

						// Get current pixel position (from override or data)
						const currentX =
							override && !Number.isNaN(override.x) ? override.x : (layoutPos?.x ?? visual.x);
						const currentY =
							override && !Number.isNaN(override.y) ? override.y : (layoutPos?.y ?? visual.y);

						// Apply delta — store exact pixel position
						setSpacePositionOverride(id, {
							x: currentX + delta.x,
							y: currentY + delta.y,
							rotation: currentRotation,
						});
					}
				} else if (selectedItemType === "icon") {
					const icon = icons.find((i) => i.id === id);
					if (icon) {
						const override = getAllIconPositionOverrides().get(id);
						const layoutPos = defaultLayout?.positions?.[id];
						const currentX = override?.x ?? layoutPos?.x ?? icon.x;
						const currentY = override?.y ?? layoutPos?.y ?? icon.y;
						setIconPositionOverride(id, {
							x: currentX + delta.x,
							y: currentY + delta.y,
						});
					}
				} else if (selectedItemType === "object") {
					const obj = objects.find((o) => o.id === id);
					if (obj) {
						const override = getAllObjectPositionOverrides().get(id);
						const layoutPos = defaultLayout?.positions?.[id];
						const currentX = override?.x ?? layoutPos?.x ?? obj.x;
						const currentY = override?.y ?? layoutPos?.y ?? obj.y;
						const currentRotation = override?.rotation ?? layoutPos?.rotation ?? obj.rotation ?? 0;
						setObjectPositionOverride(id, {
							x: currentX + delta.x,
							y: currentY + delta.y,
							rotation: currentRotation,
						});
					}
				} else if (selectedItemType === "label") {
					const label = labels.find((l) => l.id === id);
					if (label) {
						const override = getAllLabelPositionOverrides().get(id);
						const layoutPos = defaultLayout?.positions?.[id];
						const currentX = override?.x ?? layoutPos?.x ?? label.x;
						const currentY = override?.y ?? layoutPos?.y ?? label.y;
						setLabelPositionOverride(id, {
							x: currentX + delta.x,
							y: currentY + delta.y,
						});
					}
				}
			}

			commitOverrides();
		},
		[
			selectedItemIds,
			selectedItemType,
			spaceVisuals,
			icons,
			objects,
			labels,
			defaultLayout?.positions,
		],
	);

	// ── Batch rotation ─────────────────────────────────────────────────
	const handleBatchRotation = useCallback(
		(rotation: number) => {
			if (selectedItemIds.length === 0) return;

			for (const id of selectedItemIds) {
				if (selectedItemType === "space") {
					const visual = spaceVisuals.find((v) => v.spaceId === id);
					if (visual) {
						const override = getAllSpacePositionOverrides().get(id);
						const layoutPos = defaultLayout?.positions?.[id];

						// Store exact pixel position with new rotation
						const px =
							override && !Number.isNaN(override.x) ? override.x : (layoutPos?.x ?? visual.x);
						const py =
							override && !Number.isNaN(override.y) ? override.y : (layoutPos?.y ?? visual.y);
						setSpacePositionOverride(id, {
							x: px,
							y: py,
							rotation,
						});
					}
				} else if (selectedItemType === "object") {
					const obj = objects.find((o) => o.id === id);
					if (obj) {
						const override = getAllObjectPositionOverrides().get(id);
						const layoutPos = defaultLayout?.positions?.[id];
						const currentX = override?.x ?? layoutPos?.x ?? obj.x;
						const currentY = override?.y ?? layoutPos?.y ?? obj.y;
						// Keep the other fields of an in-flight override when rotating.
						setObjectPositionOverride(id, {
							...override,
							x: currentX,
							y: currentY,
							rotation,
						});
					}
				}
				// Icons don't have rotation
			}
			commitOverrides("rotation");
		},
		[selectedItemIds, selectedItemType, spaceVisuals, objects, defaultLayout?.positions],
	);

	return {
		handleAlign,
		handleDistribute,
		handleNudge,
		handleBatchRotation,
	};
}
