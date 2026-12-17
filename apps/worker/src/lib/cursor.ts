// Opaque paging cursors: base64 of a small JSON object.

export function encodeCursor(value: unknown): string {
	const bytes = new TextEncoder().encode(JSON.stringify(value));
	let binary = "";
	for (const b of bytes) binary += String.fromCharCode(b);
	return btoa(binary);
}

export function decodeCursor<T>(cursor: string | undefined): T | null {
	if (!cursor) return null;
	try {
		const binary = atob(cursor);
		const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
		return JSON.parse(new TextDecoder().decode(bytes)) as T;
	} catch {
		return null;
	}
}
