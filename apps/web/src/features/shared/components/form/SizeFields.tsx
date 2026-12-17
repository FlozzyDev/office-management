/**
 * SizeFields - Compact width/height inputs with quick scale buttons
 *
 * Features:
 * - Toggle between template size and custom size
 * - Compact input fields with -10% and +10% buttons
 * - Shows template size reference when using custom size
 */

import { useCallback, useId } from "react";

interface SizeFieldsProps {
	width: number;
	height: number;
	templateWidth?: number;
	templateHeight?: number;
	useCustomSize: boolean;
	onCustomSizeChange: (custom: boolean) => void;
	onWidthChange: (width: number) => void;
	onHeightChange: (height: number) => void;
	minSize?: number;
}

export function SizeFields({
	width,
	height,
	templateWidth,
	templateHeight,
	useCustomSize,
	onCustomSizeChange,
	onWidthChange,
	onHeightChange,
	minSize = 1,
}: SizeFieldsProps) {
	const widthId = useId();
	const heightId = useId();

	const handleDecreaseWidth = useCallback(() => {
		const decrement = Math.max(1, Math.round(width * 0.1));
		const newWidth = Math.max(minSize, width - decrement);
		onWidthChange(newWidth);
	}, [width, minSize, onWidthChange]);

	const handleIncreaseWidth = useCallback(() => {
		const increment = Math.max(1, Math.round(width * 0.1));
		onWidthChange(width + increment);
	}, [width, onWidthChange]);

	const handleDecreaseHeight = useCallback(() => {
		const decrement = Math.max(1, Math.round(height * 0.1));
		const newHeight = Math.max(minSize, height - decrement);
		onHeightChange(newHeight);
	}, [height, minSize, onHeightChange]);

	const handleIncreaseHeight = useCallback(() => {
		const increment = Math.max(1, Math.round(height * 0.1));
		onHeightChange(height + increment);
	}, [height, onHeightChange]);

	const handleWidthInput = useCallback(
		(e: React.ChangeEvent<HTMLInputElement>) => {
			const value = Number.parseInt(e.target.value, 10);
			if (!Number.isNaN(value) && value >= minSize) {
				onWidthChange(value);
			}
		},
		[minSize, onWidthChange],
	);

	const handleHeightInput = useCallback(
		(e: React.ChangeEvent<HTMLInputElement>) => {
			const value = Number.parseInt(e.target.value, 10);
			if (!Number.isNaN(value) && value >= minSize) {
				onHeightChange(value);
			}
		},
		[minSize, onHeightChange],
	);

	const scaleButtonClass =
		"px-1.5 py-1 text-xs font-medium rounded border border-border bg-muted hover:bg-muted/80 transition-colors text-muted-foreground hover:text-foreground";

	return (
		<div className="space-y-3">
			<label className="flex items-center gap-2 cursor-pointer">
				<input
					type="checkbox"
					checked={useCustomSize}
					onChange={(e) => onCustomSizeChange(e.target.checked)}
					className="w-4 h-4 rounded border-border text-primary-600 focus:ring-primary-500"
				/>
				<span className="text-sm text-foreground">Use custom size</span>
			</label>

			{useCustomSize ? (
				<div className="space-y-2">
					{/* Width row */}
					<div className="flex items-center gap-1.5">
						<label htmlFor={widthId} className="text-xs text-muted-foreground w-12 shrink-0">
							Width
						</label>
						<button
							type="button"
							onClick={handleDecreaseWidth}
							className={scaleButtonClass}
							title="Decrease width by 10%"
						>
							-10%
						</button>
						<input
							id={widthId}
							type="number"
							value={width}
							onChange={handleWidthInput}
							min={minSize}
							className="flex-1 w-16 px-2 py-1 text-sm text-center rounded border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
						/>
						<button
							type="button"
							onClick={handleIncreaseWidth}
							className={scaleButtonClass}
							title="Increase width by 10%"
						>
							+10%
						</button>
						<span className="text-xs text-muted-foreground">px</span>
					</div>

					{/* Height row */}
					<div className="flex items-center gap-1.5">
						<label htmlFor={heightId} className="text-xs text-muted-foreground w-12 shrink-0">
							Height
						</label>
						<button
							type="button"
							onClick={handleDecreaseHeight}
							className={scaleButtonClass}
							title="Decrease height by 10%"
						>
							-10%
						</button>
						<input
							id={heightId}
							type="number"
							value={height}
							onChange={handleHeightInput}
							min={minSize}
							className="flex-1 w-16 px-2 py-1 text-sm text-center rounded border border-border bg-background focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500"
						/>
						<button
							type="button"
							onClick={handleIncreaseHeight}
							className={scaleButtonClass}
							title="Increase height by 10%"
						>
							+10%
						</button>
						<span className="text-xs text-muted-foreground">px</span>
					</div>

					{/* Template reference */}
					{templateWidth !== undefined && templateHeight !== undefined && (
						<p className="text-xs text-muted-foreground">
							Template: {templateWidth} x {templateHeight} px
						</p>
					)}
				</div>
			) : (
				<div className="text-sm text-muted-foreground">
					<p>
						Template size: {templateWidth ?? "?"} x {templateHeight ?? "?"} px
					</p>
				</div>
			)}
		</div>
	);
}
