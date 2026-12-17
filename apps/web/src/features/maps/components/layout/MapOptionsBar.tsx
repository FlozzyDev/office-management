import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import { cn } from "@/lib/utils";
import { RotateCw } from "lucide-react";

/** Camera scale bounds duplicated from canvas-camera.ts. Mirrored here
 *  rather than imported to avoid pulling PIXI into this purely-presentational
 *  component. Keep these in lockstep with MIN_SCALE / MAX_SCALE in
 *  canvas-camera.ts. */
const SLIDER_MIN_SCALE = 0.25;
const SLIDER_MAX_SCALE = 3;

interface MapOptionsBarProps {
	/** Display percent: the camera scale × 100, rounded. */
	zoomPercent: number;
	/** Raw camera scale (PIXI viewport.scale.x). Drives the slider thumb. */
	currentScale: number;
	onZoomIn: () => void;
	onZoomOut: () => void;
	onZoomToFit: () => void;
	/** Called as the user drags the slider — sets the camera scale directly. */
	onSetScale: (scale: number) => void;
	onHardRefresh: () => void;
	/** When true, the bar drops below the centered NonWorkingDayBanner so
	 *  the two top-center floating cards don't collide. */
	bannerVisible?: boolean;
}

export function MapOptionsBar({
	zoomPercent,
	currentScale,
	onZoomIn,
	onZoomOut,
	onZoomToFit,
	onSetScale,
	onHardRefresh,
	bannerVisible = false,
}: MapOptionsBarProps) {
	// The slider works in raw camera scale. The HTML
	// range input handles drag, keyboard, and a11y for free — Tailwind handles
	// the visual styling.
	const handleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		onSetScale(Number.parseFloat(e.target.value));
	};

	return (
		<div
			data-fit-inset="top"
			className={cn(
				"absolute left-1/2 -translate-x-1/2 z-20 bg-white/90 backdrop-blur-md border border-gray-100 rounded-2xl shadow-lg shadow-black/5 flex items-center gap-2 px-3 py-1.5 transition-[top] duration-200 ease-out",
				// Mobile: slide to the right edge (the floor pill owns top-left)
				// and keep only the −/fit/+ cluster with bigger touch targets
				"max-sm:left-auto max-sm:right-4 max-sm:translate-x-0",
				bannerVisible ? "top-[168px]" : "top-[84px]",
			)}
		>
			{/* Refresh */}
			<Tooltip>
				<TooltipTrigger asChild>
					<button
						type="button"
						onClick={onHardRefresh}
						className="max-sm:hidden text-gray-400 hover:text-pop-700 hover:bg-pop-50/50 rounded-lg p-1 transition-colors"
					>
						<RotateCw className="w-3.5 h-3.5" />
					</button>
				</TooltipTrigger>
				<TooltipContent>Refresh</TooltipContent>
			</Tooltip>

			<div className="max-sm:hidden w-px h-4 bg-gray-200" />

			{/* Zoom group — minus / slider+% / plus laid out as one cluster.
			    The % sits directly below the slider track, centered against it,
			    so the readout reads as a label for the slider rather than a
			    sibling button. */}
			<Tooltip>
				<TooltipTrigger asChild>
					<button
						type="button"
						onClick={onZoomOut}
						className="text-gray-400 hover:text-pop-700 hover:bg-pop-50/50 rounded-lg p-1 max-sm:p-2.5 transition-colors"
					>
						<svg
							className="w-3.5 h-3.5 max-sm:w-5 max-sm:h-5"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							aria-hidden="true"
						>
							<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" />
						</svg>
					</button>
				</TooltipTrigger>
				<TooltipContent>Zoom out (10%)</TooltipContent>
			</Tooltip>

			<div className="max-sm:hidden flex flex-col items-center">
				<input
					type="range"
					min={SLIDER_MIN_SCALE}
					max={SLIDER_MAX_SCALE}
					step={0.01}
					value={currentScale}
					onChange={handleSliderChange}
					aria-label="Zoom level"
					className="w-32 h-1 bg-gray-200 rounded-full appearance-none cursor-pointer accent-pop-600 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:w-3 [&::-webkit-slider-thumb]:h-3 [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-pop-600 [&::-webkit-slider-thumb]:cursor-pointer [&::-moz-range-thumb]:appearance-none [&::-moz-range-thumb]:w-3 [&::-moz-range-thumb]:h-3 [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-pop-600 [&::-moz-range-thumb]:border-0 [&::-moz-range-thumb]:cursor-pointer"
				/>
				<span className="text-[10px] text-gray-500 font-mono tabular-nums leading-tight mt-0.5">
					{zoomPercent}%
				</span>
			</div>

			<Tooltip>
				<TooltipTrigger asChild>
					<button
						type="button"
						onClick={onZoomIn}
						className="text-gray-400 hover:text-pop-700 hover:bg-pop-50/50 rounded-lg p-1 max-sm:p-2.5 transition-colors"
					>
						<svg
							className="w-3.5 h-3.5 max-sm:w-5 max-sm:h-5"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							aria-hidden="true"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M12 4v16m8-8H4"
							/>
						</svg>
					</button>
				</TooltipTrigger>
				<TooltipContent>Zoom in (10%)</TooltipContent>
			</Tooltip>

			<div className="max-sm:hidden w-px h-4 bg-gray-200" />

			{/* Fit to content */}
			<Tooltip>
				<TooltipTrigger asChild>
					<button
						type="button"
						onClick={onZoomToFit}
						className="text-gray-400 hover:text-pop-700 hover:bg-pop-50/50 rounded-lg p-1 max-sm:p-2.5 transition-colors"
					>
						<svg
							className="w-3.5 h-3.5 max-sm:w-5 max-sm:h-5"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							aria-hidden="true"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4"
							/>
						</svg>
					</button>
				</TooltipTrigger>
				<TooltipContent>Fit to Content</TooltipContent>
			</Tooltip>
		</div>
	);
}
