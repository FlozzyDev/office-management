import { tracesApi } from "@/lib/api";
import { useCallback, useState } from "react";

export type FloorplanUploadStatus = "idle" | "uploading" | "done" | "error";

const MAX_FILE_BYTES = 10 * 1024 * 1024;
const DEMO_FLOORPLAN_URL = "/images/fox/floorplan_example.png";

interface UseFloorplanUploadOptions {
	placeId: string;
	/** Called with a local preview first, then again with the stored URL. */
	onUploaded?: (url: string, naturalWidth: number, naturalHeight: number) => void;
	/** A file passed the size check and is being read. */
	onStart?: () => void;
	/** The picture is stored. */
	onDone?: () => void;
}

/**
 * Upload of a floor's background picture. The picture is stored at once
 * (`tracesApi.uploadFloorplan`); it is not part of Save Map.
 */
export function useFloorplanUpload({
	placeId,
	onUploaded,
	onStart,
	onDone,
}: UseFloorplanUploadOptions) {
	const [status, setStatus] = useState<FloorplanUploadStatus>("idle");
	const [error, setError] = useState<string | null>(null);

	const processFile = useCallback(
		(file: File) => {
			if (file.size > MAX_FILE_BYTES) {
				setError("File must be under 10MB");
				setStatus("error");
				return;
			}

			setError(null);
			onStart?.();

			const reader = new FileReader();
			reader.onload = (event) => {
				const dataUrl = event.target?.result as string;
				const img = new Image();
				img.onload = () => {
					onUploaded?.(dataUrl, img.naturalWidth, img.naturalHeight);

					setStatus("uploading");
					tracesApi
						.uploadFloorplan(placeId, file)
						.then(({ url, naturalWidth, naturalHeight }) => {
							onUploaded?.(url, naturalWidth, naturalHeight);
							setStatus("done");
							onDone?.();
						})
						.catch((err) => {
							console.error("[FloorUpload] Upload failed:", err);
							setStatus("error");
							setError(err instanceof Error ? err.message : "Upload failed");
						});
				};
				img.onerror = () => {
					setError("Failed to read image");
					setStatus("error");
				};
				img.src = dataUrl;
			};
			reader.readAsDataURL(file);
		},
		[placeId, onUploaded, onStart, onDone],
	);

	// The bundled demo picture goes through the same upload as a user's file.
	const uploadDemoFloorplan = useCallback(async () => {
		try {
			setError(null);
			const response = await fetch(DEMO_FLOORPLAN_URL);
			if (!response.ok) throw new Error("Failed to load demo floorplan");
			const blob = await response.blob();
			processFile(new File([blob], "demo-floorplan.png", { type: "image/png" }));
		} catch (err) {
			setError(err instanceof Error ? err.message : "Failed to load demo floorplan");
			setStatus("error");
		}
	}, [processFile]);

	return { status, error, setStatus, setError, processFile, uploadDemoFloorplan };
}
