import { useState, useCallback, useEffect } from "react";

interface UseSpaceLabelOptions {
	initialLabel: string;
	initialUseAutoLabel: boolean;
	onUpdate: (data: { label?: string; use_auto_label?: boolean }) => void;
}

/**
 * Hook for managing space label state and handlers.
 * Extracts common logic from SpaceDetailPanel and SpaceDetailContent.
 */
export function useSpaceLabel({
	initialLabel,
	initialUseAutoLabel,
	onUpdate,
}: UseSpaceLabelOptions) {
	const [label, setLabel] = useState(initialLabel);
	const [useAutoLabel, setUseAutoLabel] = useState(initialUseAutoLabel);

	// Sync from props when they change
	useEffect(() => {
		setLabel(initialLabel);
		setUseAutoLabel(initialUseAutoLabel);
	}, [initialLabel, initialUseAutoLabel]);

	const handleAutoLabelToggle = useCallback(() => {
		const newValue = !useAutoLabel;
		setUseAutoLabel(newValue);
		// When switching to auto, server will regenerate the label
		onUpdate({ use_auto_label: newValue });
	}, [useAutoLabel, onUpdate]);

	const handleLabelChange = useCallback((value: string) => {
		setLabel(value);
	}, []);

	const handleLabelBlur = useCallback(() => {
		if (!useAutoLabel && label !== initialLabel) {
			onUpdate({ label: label.trim() });
		}
	}, [useAutoLabel, label, initialLabel, onUpdate]);

	return {
		label,
		setLabel: handleLabelChange,
		useAutoLabel,
		handleAutoLabelToggle,
		handleLabelBlur,
	};
}
