import { fetchApi } from "./client";

// ============================================================================
// QR Codes API
// ============================================================================

export interface QRCodeResponse {
	svgData: string;
	/** Print/download variant — QR plus the space label and SHORT CODE baked
	 *  into the artwork (the manual-entry fallback must survive printing). */
	svgDownloadData?: string;
	token: string;
	shortCode: string;
	checkInUrl: string;
	space: {
		_id: string;
		name: string;
		label?: string;
		spaceType?: string;
	};
}

interface RegenerateResponse {
	success: boolean;
	svgData: string;
	token: string;
	shortCode: string;
	checkInUrl: string;
	newVersion: number;
}

function getForSpace(spaceId: string): Promise<QRCodeResponse> {
	return fetchApi<QRCodeResponse>(`/api/qr-codes/space/${spaceId}`);
}

/** Regenerate QR code for a space (invalidates old code) */
function regenerate(spaceId: string): Promise<RegenerateResponse> {
	return fetchApi<RegenerateResponse>(`/api/qr-codes/space/${spaceId}/regenerate`, {
		method: "POST",
	});
}

export const qrCodesApi = {
	getForSpace,
	regenerate,
};
