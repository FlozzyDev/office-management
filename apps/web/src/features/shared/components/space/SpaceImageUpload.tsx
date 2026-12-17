import { ImageIcon, RefreshCw, Trash2, Loader2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { toast } from "sonner";
import { ImageCropModal } from "@/components";

const DEFAULT_MAX_FILE_SIZE = 5 * 1024 * 1024; // 5MB

/** Map common aspect CSS classes to numeric ratios */
function parseAspectRatio(aspectClass: string): number {
	if (aspectClass.includes("aspect-square")) return 1;
	if (aspectClass.includes("aspect-video")) return 16 / 9;
	// Match aspect-[N/M] patterns
	const match = aspectClass.match(/aspect-\[(\d+)\/(\d+)\]/);
	if (match) return Number(match[1]) / Number(match[2]);
	return 16 / 9; // default
}

interface SpaceImageUploadProps {
	/** Current image URL (undefined = no image) */
	imageUrl?: string;
	/** Whether the image can be edited (upload/remove) */
	editable?: boolean;
	/** Callback when image is uploaded */
	onUpload?: (file: File) => Promise<void>;
	/** Callback when image is removed */
	onRemove?: () => Promise<void>;
	/** Whether an upload/remove is in progress */
	isLoading?: boolean;
	/** Aspect ratio class (default: "aspect-video") */
	aspectClass?: string;
	/** Border radius class (default: "rounded-xl") */
	roundedClass?: string;
	/** Max file size in bytes (default: 5MB). Shows toast on violation. */
	maxFileSize?: number;
	/** Hint text shown below "Click to upload" (e.g. "Max 2MB, PNG/JPEG/WebP") */
	sizeHint?: string;
	/** Label for the remove button (default: "Remove") */
	removeLabel?: string;
	/** Explicit numeric aspect ratio for the crop tool. Overrides aspectClass parsing. */
	aspectRatio?: number;
}

/**
 * SpaceImageUpload - Reusable image display + upload component.
 *
 * States:
 * - No image + not editable: dashed border + ImageIcon + "No image"
 * - No image + editable: dashed border + ImageIcon + "Click to upload" + optional hint
 * - Has image + not editable: image in rounded container
 * - Has image + editable: image with hover overlay (Replace/Remove buttons)
 */
export function SpaceImageUpload({
	imageUrl,
	editable = false,
	onUpload,
	onRemove,
	isLoading = false,
	aspectClass = "aspect-video",
	roundedClass = "rounded-xl",
	maxFileSize = DEFAULT_MAX_FILE_SIZE,
	sizeHint,
	removeLabel = "Remove",
	aspectRatio,
}: SpaceImageUploadProps) {
	const fileInputRef = useRef<HTMLInputElement>(null);
	const [cropSrc, setCropSrc] = useState<string | null>(null);

	const resolvedAspect = aspectRatio ?? parseAspectRatio(aspectClass);

	const handleFileSelect = useCallback(
		async (e: React.ChangeEvent<HTMLInputElement>) => {
			const file = e.target.files?.[0];
			if (!file || !onUpload) return;

			// Client-side size validation with toast feedback
			if (file.size > maxFileSize) {
				const sizeMB = Math.round(maxFileSize / (1024 * 1024));
				toast.error(`File too large. Maximum size is ${sizeMB}MB.`);
				return;
			}

			// Read file as data URL and open crop modal
			const reader = new FileReader();
			reader.onload = () => {
				setCropSrc(reader.result as string);
			};
			reader.readAsDataURL(file);

			// Reset input so re-uploading the same file triggers change
			if (fileInputRef.current) {
				fileInputRef.current.value = "";
			}
		},
		[onUpload, maxFileSize],
	);

	const handleCropComplete = useCallback(
		async (croppedFile: File) => {
			setCropSrc(null);
			if (onUpload) {
				await onUpload(croppedFile);
			}
		},
		[onUpload],
	);

	const handleCropClose = useCallback(() => {
		setCropSrc(null);
	}, []);

	const openFilePicker = useCallback(() => {
		fileInputRef.current?.click();
	}, []);

	// Hidden file input (shared by all editable states)
	const fileInput = editable ? (
		<input
			ref={fileInputRef}
			type="file"
			accept="image/png,image/jpeg,image/webp"
			className="hidden"
			onChange={handleFileSelect}
			aria-label="Upload image"
		/>
	) : null;

	// Crop modal (shared by all editable states)
	const cropModal = cropSrc ? (
		<ImageCropModal
			isOpen
			onClose={handleCropClose}
			imageSrc={cropSrc}
			aspect={resolvedAspect}
			cropShape="rect"
			onCropComplete={handleCropComplete}
		/>
	) : null;

	// Loading overlay
	if (isLoading) {
		return (
			<div
				className={`w-full ${aspectClass} ${roundedClass} border-2 border-dashed border-gray-200 bg-gray-50 flex flex-col items-center justify-center gap-2`}
			>
				<Loader2 className="w-6 h-6 text-muted-foreground animate-spin" aria-hidden="true" />
				<span className="text-xs text-muted-foreground">Uploading...</span>
			</div>
		);
	}

	// No image state
	if (!imageUrl) {
		if (editable) {
			return (
				<>
					{fileInput}
					{cropModal}
					<button
						type="button"
						onClick={openFilePicker}
						className={`w-full ${aspectClass} ${roundedClass} border-2 border-dashed border-gray-200 bg-gray-50 flex flex-col items-center justify-center gap-2 hover:border-gray-300 hover:bg-gray-100 transition-colors cursor-pointer`}
					>
						<ImageIcon className="w-8 h-8 text-gray-300" aria-hidden="true" />
						<span className="text-xs text-muted-foreground">Click to upload</span>
						{sizeHint && <span className="text-[10px] text-muted-foreground/60">{sizeHint}</span>}
					</button>
				</>
			);
		}

		return (
			<div
				className={`w-full ${aspectClass} ${roundedClass} border-2 border-dashed border-gray-200 bg-gray-50 flex flex-col items-center justify-center gap-2`}
			>
				<ImageIcon className="w-8 h-8 text-gray-300" aria-hidden="true" />
				<span className="text-xs text-muted-foreground">No image</span>
			</div>
		);
	}

	// Has image state
	if (editable) {
		return (
			<>
				{fileInput}
				{cropModal}
				<div className={`relative w-full ${aspectClass} ${roundedClass} overflow-hidden group`}>
					<img src={imageUrl} alt="" className="w-full h-full object-cover" />
					{/* Hover overlay with Replace/Remove buttons */}
					<div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
						<button
							type="button"
							onClick={openFilePicker}
							className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 text-sm font-medium text-gray-700 hover:bg-white transition-colors"
						>
							<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
							Replace
						</button>
						{onRemove && (
							<button
								type="button"
								onClick={onRemove}
								className="flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/90 text-sm font-medium text-red-600 hover:bg-white transition-colors"
							>
								<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
								{removeLabel}
							</button>
						)}
					</div>
				</div>
			</>
		);
	}

	// Has image, read-only
	return (
		<div className={`w-full ${aspectClass} ${roundedClass} overflow-hidden`}>
			<img src={imageUrl} alt="" className="w-full h-full object-cover" />
		</div>
	);
}
