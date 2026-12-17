// 24 lowercase hex characters, the format the Map Builder mints in the browser.
// The first 4 bytes are the time in seconds, so ids sort by creation.
export function newId(now: number = Date.now()): string {
	const bytes = new Uint8Array(12);
	crypto.getRandomValues(bytes);
	const seconds = Math.floor(now / 1000);
	bytes[0] = (seconds >>> 24) & 0xff;
	bytes[1] = (seconds >>> 16) & 0xff;
	bytes[2] = (seconds >>> 8) & 0xff;
	bytes[3] = seconds & 0xff;
	let out = "";
	for (const b of bytes) out += b.toString(16).padStart(2, "0");
	return out;
}

export const ID_PATTERN = /^[0-9a-f]{24}$/;

export function isId(value: unknown): value is string {
	return typeof value === "string" && ID_PATTERN.test(value);
}
