import { useState, useCallback, useEffect } from "react";

interface UseSpaceCapacityOptions {
	initialCapacity: number | null | undefined;
	onUpdate: (data: { capacity: number | null }) => void;
}

/**
 * Hook for managing space capacity state and handlers.
 * Extracts common logic from SpaceDetailPanel and SpaceDetailContent.
 */
export function useSpaceCapacity({ initialCapacity, onUpdate }: UseSpaceCapacityOptions) {
	const [isSingleSpace, setIsSingleSpace] = useState(initialCapacity === 1);
	const [capacity, setCapacity] = useState(
		initialCapacity === 1 ? "1" : String(initialCapacity ?? ""),
	);

	// Sync from props when they change
	useEffect(() => {
		setIsSingleSpace(initialCapacity === 1);
		setCapacity(initialCapacity === 1 ? "1" : String(initialCapacity ?? ""));
	}, [initialCapacity]);

	const handleSingleSpaceToggle = useCallback(() => {
		const newIsSingle = !isSingleSpace;
		setIsSingleSpace(newIsSingle);
		if (newIsSingle) {
			setCapacity("1");
			onUpdate({ capacity: 1 });
		} else {
			setCapacity("");
			onUpdate({ capacity: null });
		}
	}, [isSingleSpace, onUpdate]);

	const handleCapacityChange = useCallback((value: string) => {
		const num = Number.parseInt(value, 10);
		if (value === "" || (num >= 1 && num <= 100)) {
			setCapacity(value);
		}
	}, []);

	const handleCapacityBlur = useCallback(() => {
		if (isSingleSpace) return; // Single space capacity is fixed at 1

		let newCapacity: number | null = capacity ? Number.parseInt(capacity, 10) : null;
		if (newCapacity !== null) {
			newCapacity = Math.min(100, Math.max(1, newCapacity));
			setCapacity(newCapacity.toString());
		}
		onUpdate({ capacity: newCapacity });
	}, [isSingleSpace, capacity, onUpdate]);

	return {
		isSingleSpace,
		capacity,
		handleSingleSpaceToggle,
		handleCapacityChange,
		handleCapacityBlur,
	};
}
