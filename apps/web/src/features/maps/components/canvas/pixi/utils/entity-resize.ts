/**
 * Resize handle wiring shared by desks, objects and icons.
 *
 * The drag resizes the grabbed piece and every other selected piece of the
 * same kind by one factor, each clamped to its own limits. While the drag is
 * in flight sizes are previewed in place through `applySize`; the renderer
 * recreates each container at its final size on the next render pass.
 */

import { type Size, type SizedKind, clampSize } from "@app/map-core";
import * as PIXI from "pixi.js";
import {
	beginResize,
	endResize,
	fireSizeChange,
	fireSizePreview,
	setSizeOverride,
} from "../entity-size";
import { useMapDraftStore } from "../../../../store/map-draft-store";
import { getFloorMetrics } from "../floor-metrics";
import { scheduleEntityShadowUpdate } from "../renderers/entity-shadows";
import { type ResizeHandleResult, createResizeHandle } from "./entity-handles";

/** What a resizable entity container carries for the resize code. */
export interface ResizableContainer extends PIXI.Container {
	/** Drawn size, kept current by creation and by the resize preview. */
	_size?: Size;
	/** Template size: the aspect ratio and the base of the limits. */
	_templateSize?: Size;
	_resizeHandle?: ResizeHandleResult;
}

interface EntityResizeOptions {
	kind: SizedKind;
	id: string;
	container: ResizableContainer;
	color?: number;
	/** Ids selected for this kind, read when a drag starts. */
	getSelectedIds: () => string[];
	getContainer: (id: string) => ResizableContainer | undefined;
	/** Show `size` on a live container: art, rings and handle positions. */
	applySize: (container: ResizableContainer, size: Size) => void;
}

/** Stretch the art sprites of a `visualContent` container to a drawn size. */
export function fitArtToSize(visualContent: PIXI.Container | undefined, size: Size): void {
	if (!visualContent) return;
	for (const child of visualContent.children) {
		if (child instanceof PIXI.Sprite) {
			child.width = size.width;
			child.height = size.height;
		}
	}
}

/** The entity's build signature: a change means the container is recreated. */
export function entityBuildKey(parts: Array<string | number | boolean | null | undefined>): string {
	return parts.map((part) => part ?? "").join("|");
}

export function createEntityResizeHandle(options: EntityResizeOptions): ResizeHandleResult {
	const { kind, id, container, getSelectedIds, getContainer, applySize } = options;
	const initial = container._size ?? { width: 0, height: 0 };
	const template = container._templateSize ?? initial;

	let anchorStartWidth = initial.width;
	let startSizes = new Map<string, Size>();

	const result = createResizeHandle({
		initialW: initial.width,
		initialH: initial.height,
		color: options.color,
		clampSize: (requestedWidth) => clampSize(getFloorMetrics(), kind, template, requestedWidth),
		getContainer: () => container,
		onResizeStart: () => {
			const selected = getSelectedIds();
			const memberIds = selected.includes(id) ? selected : [id];
			startSizes = new Map();
			for (const memberId of memberIds) {
				const size = getContainer(memberId)?._size;
				if (size) startSizes.set(memberId, { ...size });
			}
			anchorStartWidth = startSizes.get(id)?.width ?? initial.width;
			beginResize(startSizes.keys());
		},
		onResizeMove: (anchorSize) => {
			const factor = anchorStartWidth > 0 ? anchorSize.width / anchorStartWidth : 1;
			for (const [memberId, start] of startSizes) {
				const member = getContainer(memberId);
				if (!member) continue;
				const size =
					memberId === id
						? anchorSize
						: clampSize(
								getFloorMetrics(),
								kind,
								member._templateSize ?? start,
								start.width * factor,
							);
				member._size = size;
				applySize(member, size);
				if (memberId !== id) member._resizeHandle?.updatePosition(size.width, size.height);
				setSizeOverride(memberId, size);
				fireSizePreview(memberId, size);
			}
			scheduleEntityShadowUpdate();
		},
		onResizeEnd: () => {
			endResize();
			// One undo step for the whole selection.
			useMapDraftStore.getState().gesture(() => {
				for (const [memberId, start] of startSizes) {
					const size = getContainer(memberId)?._size;
					if (size && (size.width !== start.width || size.height !== start.height)) {
						fireSizeChange(memberId, size);
					}
				}
			});
			scheduleEntityShadowUpdate();
		},
	});

	container._resizeHandle = result;
	return result;
}
