import { Button, Input } from "@/components";
import { tracesApi } from "@/lib/api";
import { Eye, EyeOff, RotateCcw, RotateCw, Trash2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import {
	BACKGROUND_OFFSET_LIMIT,
	BACKGROUND_SCALE_MAX,
	BACKGROUND_SCALE_MIN,
	BACKGROUND_SCALE_STEP,
	clampBackgroundOffset,
	clampBackgroundScale,
	isBackgroundScaleInRange,
} from "../../../lib/background-scale";
import { FeatureHelpIcon } from "../../help";
import { useFloorplanUpload } from "../../../hooks/useFloorplanUpload";
import type { FunctionContentProps } from "../FunctionPanel";

/**
 * Floorplan → Upload sub-tab.
 *
 * Two visual states keyed off whether a floorplan already exists:
 *
 * 1. **No floorplan** — full drag-and-drop upload zone, no Remove button.
 * 2. **Floorplan attached** — collapsed summary ("The map has a floorplan
 *    uploaded") with a secondary "Upload new floorplan" button. Clicking
 *    that reveals the dropzone for replacement. Once a replacement upload
 *    completes successfully the panel auto-collapses back to the summary.
 *    The "Remove Floorplan" destructive button is always visible while a
 *    floorplan exists, regardless of whether the dropzone is expanded.
 *
 * While a floorplan exists the panel also shows its scale and X/Y offset
 * controls. Scale, offset and the map rotation below them are pending
 * floor-appearance edits, written on "Save Map".
 *
 * `processFile` flips `showUploadView` to true so the dropzone stays
 * mounted across the immediate-preview → R2-upload sequence (otherwise
 * `hasFloorplan` flipping mid-upload on a fresh upload would unmount the
 * dropzone before the user sees the success state).
 */
export function FloorUploadContent({
	placeId,
	backgroundImageUrl,
	onBackgroundImageUploaded,
	onBackgroundImageRemoved,
	floorplanVisible = true,
	onToggleFloorplanVisibility,
	backgroundImageTransform,
	onBackgroundScaleChange,
	onBackgroundOffsetChange,
	mapOrientation,
	onRotateMap,
}: FunctionContentProps) {
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [isDragging, setIsDragging] = useState(false);
	const [showUploadView, setShowUploadView] = useState(false);

	const hasFloorplan = !!backgroundImageUrl;

	const scale = backgroundImageTransform?.scale ?? 1;
	// Text being typed in the number field; null while the field is idle, so
	// it then mirrors the current scale (slider moves, floor switches).
	const [scaleText, setScaleText] = useState<string | null>(null);

	const handleScaleTextChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		setScaleText(e.target.value);
		const typed = Number.parseFloat(e.target.value);
		if (isBackgroundScaleInRange(typed)) onBackgroundScaleChange?.(clampBackgroundScale(typed));
	};

	const handleScaleTextBlur = () => {
		if (scaleText === null) return;
		const next = clampBackgroundScale(Number.parseFloat(scaleText), scale);
		if (next !== scale) onBackgroundScaleChange?.(next);
		setScaleText(null);
	};

	const handleScaleSliderChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		setScaleText(null);
		onBackgroundScaleChange?.(clampBackgroundScale(Number.parseFloat(e.target.value), scale));
	};

	const offset = { x: backgroundImageTransform?.x ?? 0, y: backgroundImageTransform?.y ?? 0 };
	const [offsetText, setOffsetText] = useState<{ x: string | null; y: string | null }>({
		x: null,
		y: null,
	});

	const handleOffsetTextChange = (axis: "x" | "y", text: string) => {
		setOffsetText((prev) => ({ ...prev, [axis]: text }));
		const typed = Number.parseFloat(text);
		if (Number.isFinite(typed)) onBackgroundOffsetChange?.(axis, clampBackgroundOffset(typed));
	};

	const handleOffsetTextBlur = (axis: "x" | "y") => {
		const text = offsetText[axis];
		if (text === null) return;
		const next = clampBackgroundOffset(Number.parseFloat(text), offset[axis]);
		if (next !== offset[axis]) onBackgroundOffsetChange?.(axis, next);
		setOffsetText((prev) => ({ ...prev, [axis]: null }));
	};

	const orientation = mapOrientation ?? 0;

	// The dropzone stays open for the whole upload: on a first upload
	// `hasFloorplan` flips mid-way and would otherwise collapse the panel.
	const pinUploadView = useCallback(() => setShowUploadView(true), []);
	const collapseUploadView = useCallback(() => setShowUploadView(false), []);
	const {
		status: uploadStatus,
		error: uploadError,
		setStatus: setUploadStatus,
		setError: setUploadError,
		processFile,
		uploadDemoFloorplan: handleUseDemoFloorplan,
	} = useFloorplanUpload({
		placeId,
		onUploaded: onBackgroundImageUploaded,
		onStart: pinUploadView,
		onDone: collapseUploadView,
	});

	const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const file = e.target.files?.[0];
		if (file) processFile(file);
	};

	const handleDrop = (e: React.DragEvent) => {
		e.preventDefault();
		setIsDragging(false);
		const file = e.dataTransfer.files?.[0];
		if (file) processFile(file);
	};

	const handleRemove = async () => {
		// Persist the deletion immediately (R2 cleanup + clear
		// background_image_url on the trace). Mirrors uploadFloorplan,
		// which also writes through to the trace synchronously — without
		// this call the URL stays in the DB and the floorplan reappears
		// after the edit-exit save (which doesn't touch background_image_url).
		try {
			setUploadError(null);
			await tracesApi.deleteFloorplan(placeId);
		} catch (err) {
			console.error("[FloorUpload] Delete failed:", err);
			setUploadError(err instanceof Error ? err.message : "Failed to delete floorplan");
			return;
		}
		onBackgroundImageRemoved?.();
		// Reset the upload session so re-entering this tab starts fresh.
		setShowUploadView(false);
		setUploadStatus("idle");
	};

	// Show the dropzone whenever there's no floorplan yet, or the user has
	// explicitly opted into replacing the existing one.
	const showDropzone = !hasFloorplan || showUploadView;
	const showCollapsedSummary = hasFloorplan && !showUploadView;

	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Upload Floorplan</h3>
				<FeatureHelpIcon helpId="upload-floorplan" label="About Upload Floorplan" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				Upload an image of your floor plan to use as a background reference.
			</p>
			<div className="border-t border-gray-100" />

			{showCollapsedSummary && (
				<>
					<p className="text-xs text-gray-500 leading-relaxed">The map has a floorplan uploaded.</p>
					<Button variant="outline" className="w-full" onClick={() => setShowUploadView(true)}>
						Upload new floorplan
					</Button>
				</>
			)}

			{showDropzone && (
				<>
					<input
						ref={fileInputRef}
						type="file"
						accept="image/png,image/jpeg,image/webp"
						onChange={handleFileChange}
						className="hidden"
						aria-label="Upload floorplan image"
					/>

					{/* biome-ignore lint/a11y/useSemanticElements: drag-drop zone */}
					<div
						role="button"
						tabIndex={0}
						onClick={() => fileInputRef.current?.click()}
						onKeyDown={(e) => {
							if (e.key === "Enter" || e.key === " ") {
								e.preventDefault();
								fileInputRef.current?.click();
							}
						}}
						onDrop={handleDrop}
						onDragOver={(e) => {
							e.preventDefault();
							setIsDragging(true);
						}}
						onDragLeave={() => setIsDragging(false)}
						className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-6 transition-colors cursor-pointer ${
							isDragging
								? "border-pop-500 bg-pop-50/50"
								: "border-gray-200 hover:border-pop-400 hover:bg-pop-50/30"
						}`}
					>
						<svg
							className="w-8 h-8 text-gray-300"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							aria-hidden="true"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={1.5}
								d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
							/>
						</svg>
						<span className="text-xs font-medium text-gray-600">
							Drag & drop or click to upload
						</span>
						<span className="text-[10px] text-gray-400">PNG, JPEG, WebP · Max 10MB</span>
					</div>

					{uploadStatus === "uploading" && <p className="text-xs text-pop-600">Uploading...</p>}
					{uploadStatus === "done" && <p className="text-xs text-green-600">Upload complete</p>}
					{uploadError && <p className="text-xs text-red-500">{uploadError}</p>}

					{!hasFloorplan && (
						<div className="rounded-xl bg-pop-50/60 border border-pop-100 p-3 space-y-2">
							<p className="text-xs text-gray-700 leading-relaxed">
								No floorplan but want to demo the builder? Use our demo floorplan!
							</p>
							<button
								type="button"
								onClick={handleUseDemoFloorplan}
								disabled={uploadStatus === "uploading"}
								className="w-full px-3 py-2 rounded-xl bg-pop-500 hover:bg-pop-600 text-white text-xs font-medium transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
							>
								Use Demo Floorplan
							</button>
						</div>
					)}
				</>
			)}

			{hasFloorplan && onBackgroundScaleChange && (
				<div className="space-y-2">
					<div className="flex items-center justify-between gap-3">
						<label htmlFor="floorplan-scale" className="text-xs text-gray-500">
							Floorplan scale
						</label>
						<div className="w-24">
							<Input
								id="floorplan-scale"
								type="number"
								inputMode="decimal"
								min={BACKGROUND_SCALE_MIN}
								max={BACKGROUND_SCALE_MAX}
								step={BACKGROUND_SCALE_STEP}
								value={scaleText ?? String(scale)}
								onChange={handleScaleTextChange}
								onBlur={handleScaleTextBlur}
								onKeyDown={(e) => {
									if (e.key === "Enter") e.currentTarget.blur();
								}}
								className="px-3 py-1.5 text-right tabular-nums"
							/>
						</div>
					</div>
					<input
						type="range"
						min={BACKGROUND_SCALE_MIN}
						max={BACKGROUND_SCALE_MAX}
						step={BACKGROUND_SCALE_STEP}
						value={scale}
						onChange={handleScaleSliderChange}
						aria-label="Floorplan scale"
						className="w-full accent-pop-600 cursor-pointer"
					/>
					<p className="text-[10px] text-gray-400 leading-relaxed">
						Size the picture until a desk or doorway in it matches one placed on the map.
					</p>
				</div>
			)}

			{hasFloorplan && onBackgroundOffsetChange && (
				<div className="space-y-2">
					<span className="block text-xs text-gray-500">Floorplan position</span>
					<div className="flex gap-3">
						{(["x", "y"] as const).map((axis) => (
							<div key={axis} className="flex flex-1 items-center gap-2">
								<label htmlFor={`floorplan-offset-${axis}`} className="text-xs text-gray-500">
									{axis.toUpperCase()}
								</label>
								<Input
									id={`floorplan-offset-${axis}`}
									type="number"
									inputMode="numeric"
									min={-BACKGROUND_OFFSET_LIMIT}
									max={BACKGROUND_OFFSET_LIMIT}
									step={1}
									value={offsetText[axis] ?? String(offset[axis])}
									onChange={(e) => handleOffsetTextChange(axis, e.target.value)}
									onBlur={() => handleOffsetTextBlur(axis)}
									onKeyDown={(e) => {
										if (e.key === "Enter") e.currentTarget.blur();
									}}
									className="px-3 py-1.5 text-right tabular-nums"
								/>
							</div>
						))}
					</div>
					<p className="text-[10px] text-gray-400 leading-relaxed">
						Moves the picture in map pixels. X moves it right, Y moves it down.
					</p>
				</div>
			)}

			{hasFloorplan && onToggleFloorplanVisibility && (
				<Button variant="outline" className="w-full" onClick={onToggleFloorplanVisibility}>
					{floorplanVisible ? (
						<Eye className="w-4 h-4 mr-2" aria-hidden="true" />
					) : (
						<EyeOff className="w-4 h-4 mr-2" aria-hidden="true" />
					)}
					{floorplanVisible ? "Hide Floorplan" : "Show Floorplan"}
				</Button>
			)}

			{hasFloorplan && onBackgroundImageRemoved && (
				<Button variant="danger" className="w-full" onClick={handleRemove}>
					<Trash2 className="w-4 h-4 mr-2" aria-hidden="true" />
					Delete Floorplan
				</Button>
			)}

			{onRotateMap && (
				<>
					<div className="border-t border-gray-100" />
					<h3 className="text-sm font-semibold text-gray-900">Rotate Map</h3>
					<p className="text-xs text-gray-500 leading-relaxed">
						Rotate the entire map 90° at a time. Walls, floor, areas, and spaces rotate together;
						icons and labels stay upright.
					</p>
					<div>
						<span className="block text-xs text-gray-500 mb-2">
							Current <span className="text-gray-400">({orientation}°)</span>
						</span>
						<div className="flex gap-2">
							<Button
								variant="outline"
								size="sm"
								className="flex-1"
								onClick={() => onRotateMap(270)}
								title="Rotate the entire map 90° counter-clockwise"
							>
								<RotateCcw className="w-4 h-4 mr-2" aria-hidden="true" />
								Rotate Left
							</Button>
							<Button
								variant="outline"
								size="sm"
								className="flex-1"
								onClick={() => onRotateMap(90)}
								title="Rotate the entire map 90° clockwise"
							>
								<RotateCw className="w-4 h-4 mr-2" aria-hidden="true" />
								Rotate Right
							</Button>
						</div>
					</div>
				</>
			)}
		</div>
	);
}
