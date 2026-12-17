/**
 * NewMapDialog — shown once when the builder opens on a floor with no map:
 * start from a floor plan picture, the demo picture, or a blank map.
 */

import { Button } from "@/components";
import { useEffect, useRef } from "react";
import { useFloorplanUpload } from "../../hooks/useFloorplanUpload";

interface NewMapDialogProps {
	isOpen: boolean;
	placeId: string;
	onBackgroundImageUploaded: () => void;
	onClose: () => void;
}

export function NewMapDialog({
	isOpen,
	placeId,
	onBackgroundImageUploaded,
	onClose,
}: NewMapDialogProps) {
	const fileInputRef = useRef<HTMLInputElement>(null);
	const { status, error, processFile, uploadDemoFloorplan } = useFloorplanUpload({
		placeId,
		onUploaded: onBackgroundImageUploaded,
		onDone: onClose,
	});
	const uploading = status === "uploading";

	// Keys stay in the dialog, as in SaveMapDialog.
	useEffect(() => {
		if (!isOpen) return;
		const onKeyDown = (e: KeyboardEvent) => {
			e.stopPropagation();
			if (e.key === "Escape" && !uploading) {
				e.preventDefault();
				onClose();
			}
		};
		window.addEventListener("keydown", onKeyDown, true);
		return () => window.removeEventListener("keydown", onKeyDown, true);
	}, [isOpen, uploading, onClose]);

	if (!isOpen) return null;

	return (
		// biome-ignore lint/a11y/useSemanticElements: react-managed conditional render, native <dialog> requires imperative show()/showModal() API
		<div
			role="dialog"
			aria-modal="true"
			aria-labelledby="new-map-dialog-title"
			data-testid="new-map-dialog"
			className="fixed inset-0 z-50 flex items-center justify-center"
		>
			<div className="absolute inset-0 bg-black/50" aria-hidden="true" />

			<div className="relative bg-card rounded-2xl shadow-xl p-6 w-full max-w-md mx-4">
				<h2 id="new-map-dialog-title" className="text-lg font-semibold text-foreground mb-2">
					Start with a floor plan
				</h2>
				<p className="text-sm text-muted-foreground mb-4">
					Upload a picture of your floor plan to trace over, or try the builder with our demo.
				</p>

				<input
					ref={fileInputRef}
					type="file"
					accept="image/png,image/jpeg,image/webp"
					onChange={(e) => {
						const file = e.target.files?.[0];
						if (file) processFile(file);
						e.target.value = "";
					}}
					className="hidden"
					aria-label="Upload floorplan image"
				/>

				<div className="flex gap-3">
					<Button
						variant="primary"
						className="flex-1"
						data-testid="new-map-upload"
						onClick={() => fileInputRef.current?.click()}
						disabled={uploading}
					>
						Upload a floor plan
					</Button>
					<Button
						variant="secondary"
						className="flex-1"
						data-testid="new-map-demo"
						onClick={uploadDemoFloorplan}
						disabled={uploading}
					>
						Use the demo floor plan
					</Button>
				</div>

				{uploading && <p className="text-xs text-pop-600 mt-3">Uploading…</p>}
				{error && (
					<p role="alert" className="text-xs text-red-500 mt-3">
						{error}
					</p>
				)}

				<button
					type="button"
					data-testid="new-map-blank"
					onClick={onClose}
					disabled={uploading}
					className="block mx-auto mt-4 text-sm text-muted-foreground hover:text-foreground underline-offset-2 hover:underline disabled:opacity-50"
				>
					Start from a blank map
				</button>
			</div>
		</div>
	);
}
