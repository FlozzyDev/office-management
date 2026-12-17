declare module "qrcode/lib/core/qrcode.js" {
	import type { QRCode, QRCodeOptions } from "qrcode";
	export function create(text: string, options?: QRCodeOptions): QRCode;
}

declare module "qrcode/lib/renderer/svg-tag.js" {
	import type { QRCode, QRCodeToStringOptions } from "qrcode";
	export function render(code: QRCode, options?: QRCodeToStringOptions): string;
}
