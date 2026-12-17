import { type Space, generateQRToken, generateShortCode } from "@app/core-domain";
import { create } from "qrcode/lib/core/qrcode.js";
import { render } from "qrcode/lib/renderer/svg-tag.js";
import { HttpError } from "../lib/errors";

// Tokens carry an organization id; an install has exactly one.
export const INSTALL_ID = "office";

export function qrSvg(url: string): string {
	return render(create(url, { errorCorrectionLevel: "M" }), { margin: 1, width: 300 });
}

function escapeXml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&apos;");
}

/** The printable code: the QR with the space label and short code under it. */
export function composeQrPrintSvg(svg: string, label: string, shortCode: string): string {
	const inner = svg.replace(/<svg([^>]*)>/, (_match, attrs: string) => {
		const cleaned = attrs.replace(/\s(?:width|height)="[^"]*"/g, "");
		return `<svg${cleaned} x="0" y="0" width="300" height="300">`;
	});
	return [
		'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="372" viewBox="0 0 300 372">',
		'<rect width="300" height="372" fill="#ffffff"/>',
		inner,
		`<text x="150" y="318" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="14" font-weight="600" fill="#374151">${escapeXml(label)}</text>`,
		'<text x="150" y="336" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="10.5" fill="#6b7280">Can\'t scan? Enter this code in the app:</text>',
		`<text x="150" y="360" text-anchor="middle" font-family="Arial, Helvetica, sans-serif" font-size="20" font-weight="bold" letter-spacing="3" fill="#111827">${escapeXml(shortCode)}</text>`,
		"</svg>",
	].join("");
}

export interface SpaceQr {
	token: string;
	shortCode: string;
	checkInUrl: string;
	svgData: string;
}

/** Signs a check-in token for the space's current QR version and draws it. */
export async function spaceQr(
	config: { secret: string | undefined; baseUrl: string },
	space: Pick<Space, "_id" | "qr_version">,
): Promise<SpaceQr> {
	if (!config.secret) throw new HttpError(503, "QR code generation is currently unavailable");
	const identity = { orgId: INSTALL_ID, resourceId: space._id, version: space.qr_version };
	const [token, shortCode] = await Promise.all([
		generateQRToken(identity, config.secret),
		generateShortCode(identity, config.secret),
	]);
	const checkInUrl = `${config.baseUrl.replace(/\/$/, "")}/checkin/scan/${token}`;
	return { token, shortCode, checkInUrl, svgData: qrSvg(checkInUrl) };
}
