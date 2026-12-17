import type { RefObject } from "react";
import { useCallback } from "react";
import { useFoundationEditStore } from "../../../../store/foundation-edit-store";
import { useSectionEditStore } from "../../../../store/section-edit-store";
import { findFoundationVerticesInRect } from "../../foundation-hit-testing";
import { findSectionVerticesInRect } from "../../section-hit-testing";
import { getDraft } from "../../../../store/map-draft-store";

interface UseMarqueeSelectionParams {
	containerRef: RefObject<HTMLDivElement | null>;
	marqueeRef: RefObject<HTMLDivElement | null>;
	getWorldPosition: (clientX: number, clientY: number) => { x: number; y: number } | null;
	/** Callback for entity (space/icon/object) marquee selection in general mode */
	onEntityMarquee?: (
		rect: { x: number; y: number; width: number; height: number },
		shiftKey: boolean,
	) => void;
}

// Module-level marquee state for 60fps tracking (no React re-renders)
let marqueeState: { startScreenX: number; startScreenY: number } | null = null;

/**
 * Handles marquee (rectangle) selection for both section vertex editing
 * and general entity selection in admin mode.
 * Returns a startMarquee function to be called from pointer down handlers.
 */
export function useMarqueeSelection({
	containerRef,
	marqueeRef,
	getWorldPosition,
	onEntityMarquee,
}: UseMarqueeSelectionParams) {
	const startMarquee = useCallback(
		(e: PointerEvent) => {
			marqueeState = {
				startScreenX: e.clientX,
				startScreenY: e.clientY,
			};
			const marqueeEl = marqueeRef.current;

			const onMove = (me: PointerEvent) => {
				if (!marqueeState || !marqueeEl) return;
				const containerRect = containerRef.current?.getBoundingClientRect();
				if (!containerRect) return;

				const startX = marqueeState.startScreenX - containerRect.left;
				const startY = marqueeState.startScreenY - containerRect.top;
				const curX = me.clientX - containerRect.left;
				const curY = me.clientY - containerRect.top;

				marqueeEl.style.display = "block";
				marqueeEl.style.left = `${Math.min(startX, curX)}px`;
				marqueeEl.style.top = `${Math.min(startY, curY)}px`;
				marqueeEl.style.width = `${Math.abs(curX - startX)}px`;
				marqueeEl.style.height = `${Math.abs(curY - startY)}px`;
			};

			const onUp = (me: PointerEvent) => {
				if (marqueeState) {
					const worldStart = getWorldPosition(marqueeState.startScreenX, marqueeState.startScreenY);
					const worldEnd = getWorldPosition(me.clientX, me.clientY);

					if (worldStart && worldEnd) {
						const rect = {
							x: Math.min(worldStart.x, worldEnd.x),
							y: Math.min(worldStart.y, worldEnd.y),
							width: Math.abs(worldEnd.x - worldStart.x),
							height: Math.abs(worldEnd.y - worldStart.y),
						};

						const state = useSectionEditStore.getState();

						if (state.editingSectionId) {
							// Section vertex mode: select vertices in rect
							const section = getDraft().sections.get(state.editingSectionId ?? "");
							if (section) {
								const vertexIds = findSectionVerticesInRect(section, rect);

								if (vertexIds.length > 0) {
									if (me.shiftKey) {
										const newSelection = new Set(state.vertexSelection.selectedIds);
										for (const id of vertexIds) {
											newSelection.add(id);
										}
										useSectionEditStore.setState({
											vertexSelection: {
												...state.vertexSelection,
												selectedIds: newSelection,
											},
										});
									} else {
										useSectionEditStore.setState({
											vertexSelection: {
												selectedIds: new Set(vertexIds),
												activeId: null,
												activeRingIndex: 0,
											},
										});
									}
								} else if (!me.shiftKey) {
									useSectionEditStore.setState({
										vertexSelection: {
											selectedIds: new Set<string>(),
											activeId: null,
											activeRingIndex: 0,
										},
									});
								}
							}
						} else {
							// Foundation vertex mode: select vertices in rect
							const foundationState = useFoundationEditStore.getState();
							const { foundation } = getDraft();
							if (foundationState.isFoundationEditMode && foundation) {
								const vertexIds = findFoundationVerticesInRect(foundation, rect);

								if (vertexIds.length > 0) {
									if (me.shiftKey) {
										const newSelection = new Set(foundationState.vertexSelection.selectedIds);
										for (const id of vertexIds) {
											newSelection.add(id);
										}
										useFoundationEditStore.setState({
											vertexSelection: {
												...foundationState.vertexSelection,
												selectedIds: newSelection,
											},
										});
									} else {
										useFoundationEditStore.setState({
											vertexSelection: {
												selectedIds: new Set(vertexIds),
												activeId: null,
											},
										});
									}
								} else if (!me.shiftKey) {
									useFoundationEditStore.setState({
										vertexSelection: {
											selectedIds: new Set<string>(),
											activeId: null,
										},
									});
								}
							} else if (onEntityMarquee) {
								// General admin mode: select entities in rect
								onEntityMarquee(rect, me.shiftKey);
							}
						}
					}
					marqueeState = null;
				}

				if (marqueeRef.current) {
					marqueeRef.current.style.display = "none";
				}
				window.removeEventListener("pointermove", onMove);
				window.removeEventListener("pointerup", onUp);
			};

			window.addEventListener("pointermove", onMove);
			window.addEventListener("pointerup", onUp);
			e.stopPropagation();
		},
		[containerRef, marqueeRef, getWorldPosition, onEntityMarquee],
	);

	return { startMarquee };
}
