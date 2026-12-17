import { fetchApi } from "@/lib/api";
import { useMutation } from "@tanstack/react-query";

export interface QRCheckInSpaceInfo {
	spaceId: string;
	spaceName: string;
	spaceType: string;
	floorName: string;
	buildingName?: string;
}

export interface QRReservationSummary {
	reservationId: string;
	title?: string;
	startTime: string;
	endTime: string;
}

interface QRCheckInError {
	code: string;
	message: string;
}

export interface QRCheckInResponse {
	success: boolean;
	checked_in_at?: string;
	spaceInfo?: QRCheckInSpaceInfo;
	disambiguate?: QRReservationSummary[];
	error?: QRCheckInError;
	/** The user's matched reservation when check-in itself failed (too early/late) */
	reservationSummary?: QRReservationSummary;
	/** ISO time the check-in window opens (present on CHECK_IN_TOO_EARLY) */
	checkInOpensAt?: string;
}

export interface QRTokenInfoResponse {
	valid: boolean;
	spaceInfo?: QRCheckInSpaceInfo;
	error?: QRCheckInError;
}

/**
 * Mutation hook for verifying a QR token and performing check-in.
 */
export function useQRCheckIn() {
	return useMutation({
		mutationFn: (token: string) =>
			fetchApi<QRCheckInResponse>("/api/qr-checkin/verify", {
				method: "POST",
				body: { token },
			}),
	});
}

/**
 * Mutation hook for selecting a specific reservation during disambiguation.
 */
export function useQRCheckInSelect() {
	return useMutation({
		mutationFn: (params: { token: string; reservationId: string }) =>
			fetchApi<QRCheckInResponse>("/api/qr-checkin/verify-select", {
				method: "POST",
				body: params,
			}),
	});
}

/**
 * Mutation hook for fetching space info from a QR token (without checking in).
 */
export function useQRTokenInfo() {
	return useMutation({
		mutationFn: (token: string) =>
			fetchApi<QRTokenInfoResponse>("/api/qr-checkin/info", {
				method: "POST",
				body: { token },
			}),
	});
}

/**
 * Mutation hook for resolving a printed 8-char short code to a QR token.
 */
export function useShortCodeLookup() {
	return useMutation({
		mutationFn: (shortCode: string) =>
			fetchApi<{ valid: boolean; token?: string; error?: QRCheckInError }>(
				"/api/qr-checkin/short-code",
				{
					method: "POST",
					body: { shortCode },
				},
			),
	});
}
