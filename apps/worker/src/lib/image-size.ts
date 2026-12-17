export interface ImageSize {
	width: number;
	height: number;
}

const u16be = (b: Uint8Array, i: number) => ((b[i] ?? 0) << 8) | (b[i + 1] ?? 0);
const u24le = (b: Uint8Array, i: number) =>
	(b[i] ?? 0) | ((b[i + 1] ?? 0) << 8) | ((b[i + 2] ?? 0) << 16);
const u32be = (b: Uint8Array, i: number) => u16be(b, i) * 65536 + u16be(b, i + 2);

function jpegSize(b: Uint8Array): ImageSize | null {
	let i = 2;
	while (i + 9 < b.length) {
		if (b[i] !== 0xff) return null;
		const marker = b[i + 1] ?? 0;
		// Start-of-frame markers carry the size; C4, C8 and CC are other tables.
		if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc)
			return { height: u16be(b, i + 5), width: u16be(b, i + 7) };
		i += 2 + u16be(b, i + 2);
	}
	return null;
}

function webpSize(b: Uint8Array): ImageSize | null {
	const chunk = String.fromCharCode(...b.subarray(12, 16));
	if (chunk === "VP8X") return { width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
	if (chunk === "VP8 ")
		return {
			width: ((b[26] ?? 0) | ((b[27] ?? 0) << 8)) & 0x3fff,
			height: ((b[28] ?? 0) | ((b[29] ?? 0) << 8)) & 0x3fff,
		};
	if (chunk === "VP8L") {
		const bits =
			(b[21] ?? 0) | ((b[22] ?? 0) << 8) | ((b[23] ?? 0) << 16) | ((b[24] ?? 0) * 16777216);
		return { width: (bits & 0x3fff) + 1, height: (Math.floor(bits / 16384) & 0x3fff) + 1 };
	}
	return null;
}

/** Pixel size from a PNG, JPEG or WebP header, or null when it cannot be read. */
export function imageSize(bytes: Uint8Array, contentType: string): ImageSize | null {
	const size =
		contentType === "image/png"
			? { width: u32be(bytes, 16), height: u32be(bytes, 20) }
			: contentType === "image/jpeg"
				? jpegSize(bytes)
				: contentType === "image/webp"
					? webpSize(bytes)
					: null;
	return size && size.width > 0 && size.height > 0 ? size : null;
}
