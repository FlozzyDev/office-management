export const IMAGE_MAX_SIZE = {
	floorplan: 4000,
	space: 1600,
	place: 800,
	logo: 512,
	avatar: 256,
} as const;

interface ResizeOptions {
	/** Longest side in pixels; smaller images are not enlarged. */
	maxSize: number;
	quality?: number;
	/** Keep transparency when the browser cannot encode WebP (PNG instead of JPEG). */
	keepAlpha?: boolean;
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
	return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

function draw(source: CanvasImageSource, width: number, height: number, background?: string) {
	const canvas = document.createElement("canvas");
	canvas.width = width;
	canvas.height = height;
	const ctx = canvas.getContext("2d");
	if (!ctx) throw new Error("Could not process image");
	if (background) {
		ctx.fillStyle = background;
		ctx.fillRect(0, 0, width, height);
	}
	ctx.drawImage(source, 0, 0, width, height);
	return canvas;
}

/**
 * Prepares an image for upload: applies the EXIF orientation, fits it inside
 * maxSize and re-encodes it (which also drops metadata).
 */
export async function resizeImage(
	file: Blob,
	{ maxSize, quality = 0.85, keepAlpha = false }: ResizeOptions,
): Promise<File> {
	const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
	try {
		const scale = Math.min(1, maxSize / Math.max(bitmap.width, bitmap.height));
		const width = Math.max(1, Math.round(bitmap.width * scale));
		const height = Math.max(1, Math.round(bitmap.height * scale));

		let blob = await toBlob(draw(bitmap, width, height), "image/webp", quality);
		if (blob?.type !== "image/webp") {
			blob = keepAlpha
				? await toBlob(draw(bitmap, width, height), "image/png", quality)
				: await toBlob(draw(bitmap, width, height, "#ffffff"), "image/jpeg", quality);
		}
		if (!blob) throw new Error("Could not process image");

		const extension = blob.type.split("/")[1]?.replace("jpeg", "jpg") ?? "img";
		const baseName = file instanceof File ? file.name.replace(/\.[^.]+$/, "") : "image";
		return new File([blob], `${baseName}.${extension}`, { type: blob.type });
	} finally {
		bitmap.close();
	}
}

export async function svgToPng(svg: string, scale = 2): Promise<Blob> {
	const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
	try {
		const image = new Image();
		image.src = url;
		await image.decode();
		const canvas = draw(image, image.naturalWidth * scale, image.naturalHeight * scale, "#ffffff");
		const blob = await toBlob(canvas, "image/png", 1);
		if (!blob) throw new Error("Could not render image");
		return blob;
	} finally {
		URL.revokeObjectURL(url);
	}
}
