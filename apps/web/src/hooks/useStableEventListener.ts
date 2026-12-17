import { useEffect, useRef } from "react";

type EventMap = WindowEventMap & DocumentEventMap & HTMLElementEventMap;

interface UseStableEventListenerOptions {
	/** Only attach listener when this is true (default: true) */
	enabled?: boolean;
	/** Event listener options */
	capture?: boolean;
	passive?: boolean;
	once?: boolean;
}

/**
 * Attach an event listener with a stable handler reference.
 *
 * Solves the common React bug where event listeners accumulate because
 * removeEventListener fails to match the original handler reference.
 *
 * The handler can safely reference props/state that change - the hook
 * stores the latest handler in a ref and calls it from a stable wrapper.
 *
 * @example
 * // Handler can use changing values without causing listener accumulation
 * useStableEventListener(document, "keydown", (e) => {
 *   if (selectedIds.length === 0) return; // selectedIds can change!
 *   if (e.key === "Escape") clearSelection();
 * });
 *
 * @example
 * // Conditionally enable the listener
 * useStableEventListener(document, "mousemove", handleDrag, { enabled: isDragging });
 */
export function useStableEventListener<K extends keyof EventMap>(
	target: EventTarget | null | undefined,
	eventType: K,
	handler: (event: EventMap[K]) => void,
	options?: UseStableEventListenerOptions,
): void {
	const { enabled = true, capture, passive, once } = options ?? {};

	// Store latest handler in ref - updated on every render
	const handlerRef = useRef(handler);
	handlerRef.current = handler;

	useEffect(() => {
		if (!enabled || !target) return;

		// Stable wrapper that calls the latest handler
		const stableHandler = (event: Event) => {
			handlerRef.current(event as EventMap[K]);
		};

		const listenerOptions = { capture, passive, once };
		target.addEventListener(eventType, stableHandler, listenerOptions);

		return () => {
			target.removeEventListener(eventType, stableHandler, listenerOptions);
		};
	}, [target, eventType, enabled, capture, passive, once]);
}
