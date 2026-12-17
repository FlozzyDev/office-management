/**
 * useSizeManager - Hook for managing custom size state in detail panels
 *
 * Encapsulates the common pattern of toggling between template size and custom size,
 * with automatic state sync when node dimensions change.
 */

import { useState, useEffect, useCallback } from "react";

interface UseSizeManagerOptions {
	currentWidth?: number;
	currentHeight?: number;
	templateWidth?: number;
	templateHeight?: number;
	onUpdate: (updates: { width?: number; height?: number }) => void;
}

interface SizeManagerResult {
	/** Whether custom size is being used */
	useCustomSize: boolean;
	/** Current effective width (custom or template) */
	width: number;
	/** Current effective height (custom or template) */
	height: number;
	/** Template width for reference */
	templateWidth: number | undefined;
	/** Template height for reference */
	templateHeight: number | undefined;
	/** Toggle custom size on/off */
	handleCustomSizeChange: (custom: boolean) => void;
	/** Update width (only works when useCustomSize is true) */
	handleWidthChange: (width: number) => void;
	/** Update height (only works when useCustomSize is true) */
	handleHeightChange: (height: number) => void;
}

export function useSizeManager({
	currentWidth,
	currentHeight,
	templateWidth,
	templateHeight,
	onUpdate,
}: UseSizeManagerOptions): SizeManagerResult {
	// Track custom size state - true if node has custom dimensions
	const [useCustomSize, setUseCustomSize] = useState(
		currentWidth !== undefined || currentHeight !== undefined,
	);

	// Sync custom size state when node changes
	useEffect(() => {
		setUseCustomSize(currentWidth !== undefined || currentHeight !== undefined);
	}, [currentWidth, currentHeight]);

	// Effective dimensions (custom or template fallback)
	const effectiveWidth = currentWidth ?? templateWidth ?? 24;
	const effectiveHeight = currentHeight ?? templateHeight ?? 24;

	const handleCustomSizeChange = useCallback(
		(custom: boolean) => {
			setUseCustomSize(custom);
			if (!custom) {
				// Clear custom size to use template size
				onUpdate({ width: undefined, height: undefined });
			} else {
				// Initialize with template size
				onUpdate({
					width: templateWidth ?? 24,
					height: templateHeight ?? 24,
				});
			}
		},
		[templateWidth, templateHeight, onUpdate],
	);

	const handleWidthChange = useCallback(
		(width: number) => {
			if (useCustomSize) {
				onUpdate({ width });
			}
		},
		[useCustomSize, onUpdate],
	);

	const handleHeightChange = useCallback(
		(height: number) => {
			if (useCustomSize) {
				onUpdate({ height });
			}
		},
		[useCustomSize, onUpdate],
	);

	return {
		useCustomSize,
		width: effectiveWidth,
		height: effectiveHeight,
		templateWidth,
		templateHeight,
		handleCustomSizeChange,
		handleWidthChange,
		handleHeightChange,
	};
}
