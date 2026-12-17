import type { Env } from "../env";
import { badRequest } from "./errors";

const TYPES: Record<string, (b: Uint8Array) => boolean> = {
	"image/png": (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47,
	"image/jpeg": (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
	"image/webp": (b) =>
		b[0] === 0x52 &&
		b[1] === 0x49 &&
		b[2] === 0x46 &&
		b[3] === 0x46 &&
		b[8] === 0x57 &&
		b[9] === 0x45 &&
		b[10] === 0x42 &&
		b[11] === 0x50,
};

export interface ImageUpload {
	bytes: Uint8Array;
	contentType: string;
}

/**
 * Reads an uploaded image and checks size and type. The browser resizes
 * before upload; the server only confirms the bytes are the image type they
 * claim to be.
 */
export async function readImage(file: unknown, maxBytes: number): Promise<ImageUpload> {
	if (!(file instanceof File)) throw badRequest("No file uploaded");
	if (file.size > maxBytes)
		throw badRequest(`File too large. Maximum size is ${Math.round(maxBytes / 1024 / 1024)}MB.`);
	const sniff = TYPES[file.type];
	if (!sniff) throw badRequest("Invalid file type. Only PNG, JPEG, and WebP are allowed.");
	const bytes = new Uint8Array(await file.arrayBuffer());
	if (!sniff(bytes)) throw badRequest("File content does not match its declared type.");
	return { bytes, contentType: file.type };
}

export function fileUrl(key: string, version: number = Date.now()): string {
	return `/api/files/${key}?v=${version}`;
}

/** The R2 key behind a URL made by `fileUrl`, or null for any other URL. */
export function keyFromUrl(url: string | null | undefined): string | null {
	if (!url?.startsWith("/api/files/")) return null;
	return url.slice("/api/files/".length).split("?")[0] ?? null;
}

export async function putFile(env: Env, key: string, upload: ImageUpload): Promise<string> {
	await env.FILES.put(key, upload.bytes, { httpMetadata: { contentType: upload.contentType } });
	return fileUrl(key);
}

export async function deleteFileByUrl(env: Env, url: string | null | undefined): Promise<void> {
	const key = keyFromUrl(url);
	if (key) await env.FILES.delete(key);
}
