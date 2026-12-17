import { useState, useCallback, useRef } from "react";
import { useStableEventListener } from "./useStableEventListener";

interface Point {
	x: number;
	y: number;
}

interface MarqueeState {
	isSelecting: boolean;
	startPoint: Point | null;
	currentPoint: Point | null;
	rect: DOMRect | null;
}

interface UseMarqueeSelectOptions {
	/** Ref to the container element where marquee can be initiated */
	containerRef: React.RefObject<HTMLElement | null>;
	/** Called when marquee selection completes. additive=true when shift was held */
	onSelect: (rect: DOMRect, additive: boolean) => void;
	/** Whether marquee selection is enabled (default: true) */
	enabled?: boolean;
	/** Selector for elements that should NOT trigger marquee when clicked */
	ignoreSelector?: string;
}

/**
 * useMarqueeSelect - Hook for drag-to-select marquee behavior
 *
 * Usage:
 * ```tsx
 * const { marqueeRect, isSelecting, handleMouseDown } = useMarqueeSelect({
 *   containerRef,
 *   onSelect: (rect, additive) => {
 *     const selectedIds = findItemsInRect(rect);
 *     if (additive) {
 *       addToSelection(selectedIds);
 *     } else {
 *       setSelection(selectedIds);
 *     }
 *   },
 *   ignoreSelector: "[data-item-id]", // Don't start marquee on items
 * });
 *
 * return (
 *   <div ref={containerRef} onMouseDown={handleMouseDown}>
 *     {items}
 *     <MarqueeOverlay rect={marqueeRect} />
 *   </div>
 * );
 * ```
 */
export function useMarqueeSelect({
	containerRef: _containerRef,
	onSelect,
	enabled = true,
	ignoreSelector,
}: UseMarqueeSelectOptions) {
	// Note: _containerRef is available for future use (e.g., constraining marquee to container bounds)
	// Currently, mouse events are attached to document and handleMouseDown is passed to container
	const [state, setState] = useState<MarqueeState>({
		isSelecting: false,
		startPoint: null,
		currentPoint: null,
		rect: null,
	});

	const isSelectingRef = useRef(false);

	const handleMouseDown = useCallback(
		(e: React.MouseEvent) => {
			if (!enabled) return;

			// Only start marquee on left click
			if (e.button !== 0) return;

			// Don't start marquee if clicking on an item (use ignoreSelector)
			if (ignoreSelector) {
				const target = e.target as HTMLElement;
				if (target.closest(ignoreSelector)) return;
			}

			const point = { x: e.clientX, y: e.clientY };

			setState({
				isSelecting: true,
				startPoint: point,
				currentPoint: point,
				rect: null,
			});
			isSelectingRef.current = true;
		},
		[enabled, ignoreSelector],
	);

	const handleMouseMove = useCallback((e: MouseEvent) => {
		if (!isSelectingRef.current) return;

		const currentPoint = { x: e.clientX, y: e.clientY };

		setState((prev) => {
			if (!prev.startPoint) return prev;

			const rect = new DOMRect(
				Math.min(prev.startPoint.x, currentPoint.x),
				Math.min(prev.startPoint.y, currentPoint.y),
				Math.abs(currentPoint.x - prev.startPoint.x),
				Math.abs(currentPoint.y - prev.startPoint.y),
			);

			return {
				...prev,
				currentPoint,
				rect,
			};
		});
	}, []);

	const handleMouseUp = useCallback(
		(e: MouseEvent) => {
			if (!isSelectingRef.current) return;

			setState((prev) => {
				// Only trigger selection if drag was significant (not just a click)
				if (prev.rect && prev.rect.width > 5 && prev.rect.height > 5) {
					onSelect(prev.rect, e.shiftKey);
				}

				return {
					isSelecting: false,
					startPoint: null,
					currentPoint: null,
					rect: null,
				};
			});

			isSelectingRef.current = false;
		},
		[onSelect],
	);

	// Use stable event listeners to prevent listener accumulation
	// when onSelect callback changes
	useStableEventListener(document, "mousemove", handleMouseMove, { enabled });
	useStableEventListener(document, "mouseup", handleMouseUp, { enabled });

	return {
		/** Current marquee rectangle (null when not selecting) */
		marqueeRect: state.rect,
		/** Whether a marquee selection is in progress */
		isSelecting: state.isSelecting,
		/** Mouse down handler - attach to container's onMouseDown */
		handleMouseDown,
	};
}
