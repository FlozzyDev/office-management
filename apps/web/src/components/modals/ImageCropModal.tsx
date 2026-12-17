import { useState, useCallback } from "react";
import Cropper from "react-easy-crop";
import type { Area } from "react-easy-crop";
import { Button, Card } from "@/components";
import { Crop, ZoomIn, ZoomOut } from "lucide-react";

interface ImageCropModalProps {
	isOpen: boolean;
	onClose: () => void;
	/** Data URL of the raw image selected by the user */
	imageSrc: string;
	/** Aspect ratio for the crop area (e.g., 1 for square, 16/9 for wide) */
	aspect: number;
	/** Shape of the crop area */
	cropShape?: "rect" | "round";
	/** Called with the cropped image File when user confirms */
	onCropComplete: (croppedFile: File) => void;
	/** Whether the crop is being processed */
	isProcessing?: boolean;
}

/**
 * Extract cropped pixels from an image using an offscreen canvas.
 * Returns a WebP blob of the cropped region.
 */
async function getCroppedImg(imageSrc: string, pixelCrop: Area): Promise<Blob> {
	const image = new Image();
	image.crossOrigin = "anonymous";

	await new Promise<void>((resolve, reject) => {
		image.onload = () => resolve();
		image.onerror = () => reject(new Error("Failed to load image"));
		image.src = imageSrc;
	});

	const canvas = document.createElement("canvas");
	canvas.width = pixelCrop.width;
	canvas.height = pixelCrop.height;

	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Failed to get canvas context");

	ctx.drawImage(
		image,
		pixelCrop.x,
		pixelCrop.y,
		pixelCrop.width,
		pixelCrop.height,
		0,
		0,
		pixelCrop.width,
		pixelCrop.height,
	);

	return new Promise<Blob>((resolve, reject) => {
		canvas.toBlob(
			(blob) => {
				if (blob) resolve(blob);
				else reject(new Error("Failed to create image blob"));
			},
			"image/webp",
			0.9,
		);
	});
}

export function ImageCropModal({
	isOpen,
	onClose,
	imageSrc,
	aspect,
	cropShape = "rect",
	onCropComplete,
	isProcessing = false,
}: ImageCropModalProps) {
	const [crop, setCrop] = useState({ x: 0, y: 0 });
	const [zoom, setZoom] = useState(1);
	const [croppedAreaPixels, setCroppedAreaPixels] = useState<Area | null>(null);

	const handleCropComplete = useCallback((_croppedArea: Area, croppedPixels: Area) => {
		setCroppedAreaPixels(croppedPixels);
	}, []);

	const handleConfirm = useCallback(async () => {
		if (!croppedAreaPixels) return;

		try {
			const blob = await getCroppedImg(imageSrc, croppedAreaPixels);
			const file = new File([blob], "cropped-image.webp", {
				type: "image/webp",
			});
			onCropComplete(file);
		} catch {
			// If cropping fails, close silently — the parent handles upload errors
			onClose();
		}
	}, [croppedAreaPixels, imageSrc, onCropComplete, onClose]);

	const handleBackdropClick = useCallback(
		(e: React.MouseEvent) => {
			if (e.target === e.currentTarget && !isProcessing) {
				onClose();
			}
		},
		[onClose, isProcessing],
	);

	if (!isOpen) return null;

	return (
		// biome-ignore lint/a11y/useSemanticElements: react-managed conditional render, native <dialog> requires imperative show()/showModal() API
		<div
			role="dialog"
			aria-modal="true"
			className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4"
			onClick={handleBackdropClick}
			onKeyDown={(e) => {
				if (e.key === "Escape" && !isProcessing) onClose();
			}}
		>
			<Card className="w-full max-w-lg mx-4 overflow-hidden">
				{/* Header */}
				<div className="flex items-center gap-2 px-6 pt-5 pb-3">
					<Crop className="w-5 h-5 text-muted-foreground" aria-hidden="true" />
					<h3 className="text-lg font-semibold text-foreground">Crop Image</h3>
				</div>

				{/* Cropper Area */}
				<div className="relative w-full h-72 bg-gray-950">
					<Cropper
						image={imageSrc}
						crop={crop}
						zoom={zoom}
						aspect={aspect}
						cropShape={cropShape}
						onCropChange={setCrop}
						onZoomChange={setZoom}
						onCropComplete={handleCropComplete}
					/>
				</div>

				{/* Zoom Control */}
				<div className="flex items-center gap-3 px-6 py-3">
					<ZoomOut className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
					<input
						type="range"
						min={1}
						max={3}
						step={0.05}
						value={zoom}
						onChange={(e) => setZoom(Number(e.target.value))}
						className="flex-1 accent-primary"
						aria-label="Zoom level"
					/>
					<ZoomIn className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
				</div>

				{/* Actions */}
				<div className="flex gap-3 px-6 pb-5">
					<Button
						type="button"
						variant="secondary"
						className="flex-1"
						onClick={onClose}
						disabled={isProcessing}
					>
						Cancel
					</Button>
					<Button
						type="button"
						variant="primary"
						className="flex-1"
						onClick={handleConfirm}
						isLoading={isProcessing}
						disabled={!croppedAreaPixels}
					>
						Crop & Upload
					</Button>
				</div>
			</Card>
		</div>
	);
}
