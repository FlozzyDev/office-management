import {
	type QRTokenPayload,
	type Reservation,
	type Space,
	generateQRToken,
	generateShortCode,
	verifyQRToken,
} from "@app/core-domain";
import type { Actor } from "../../auth/middleware";
import type { Db } from "../../db";
import { todayIn } from "../../lib/time";
import { placeRepository } from "../../repos/places";
import { reservationRepository } from "../../repos/reservations";
import { spaceRepository } from "../../repos/spaces";
import { INSTALL_ID } from "../qr";
import { checkIn } from "./check-in";
import type { Deps } from "./effects";
import { ReservationError } from "./errors";

export interface SpaceInfo {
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
	isRecurring: boolean;
}

interface QRError {
	code: string;
	message: string;
	details?: Record<string, unknown>;
}

export interface QRCheckInResult {
	success: boolean;
	reservation?: Reservation;
	error?: QRError;
	spaceInfo?: SpaceInfo;
	disambiguate?: QRReservationSummary[];
	reservationSummary?: QRReservationSummary;
	checkInOpensAt?: string;
}

const UNAVAILABLE: QRError = {
	code: "QR_SERVICE_UNAVAILABLE",
	message: "QR check-in is currently unavailable. Please try again later.",
};
const INVALID: QRError = {
	code: "QR_TOKEN_INVALID",
	message: "This QR code is invalid or expired.",
};
const MISMATCH: QRError = {
	code: "QR_ORG_MISMATCH",
	message: "This QR code is for a different organization.",
};
const SPACE_GONE: QRError = {
	code: "QR_SPACE_NOT_FOUND",
	message: "The space for this QR code no longer exists.",
};

type Verified = { space: Space; payload: QRTokenPayload } | { error: QRError };

async function verify(db: Db, secret: string | undefined, token: string): Promise<Verified> {
	if (!secret) return { error: UNAVAILABLE };
	let payload: QRTokenPayload | null = null;
	try {
		payload = await verifyQRToken(token, secret);
	} catch {
		payload = null;
	}
	if (!payload) return { error: INVALID };
	if (payload.orgId !== INSTALL_ID) return { error: MISMATCH };
	const space = await spaceRepository.getById(db, payload.resourceId);
	if (!space) return { error: SPACE_GONE };
	return { space, payload };
}

async function spaceInfo(db: Db, space: Space): Promise<SpaceInfo> {
	const hierarchy = await placeRepository.getHierarchy(db, space.place_id);
	return {
		spaceId: space._id,
		spaceName: space.name ?? space.label,
		spaceType: space.space_type_id,
		floorName: hierarchy.find((p) => p.type === "Floor")?.name ?? "Unknown Floor",
		buildingName: hierarchy.find((p) => p.type === "Building")?.name,
	};
}

function summary(r: Reservation): QRReservationSummary {
	return {
		reservationId: r._id,
		title: r.title,
		startTime: r.start_datetime?.toISOString() ?? `${r.date}T00:00:00Z`,
		endTime: r.end_datetime?.toISOString() ?? `${r.date}T23:59:59Z`,
		isRecurring: false,
	};
}

async function attempt(
	deps: Deps,
	actor: Actor,
	reservation: Reservation,
	info: SpaceInfo,
	now: Date,
): Promise<QRCheckInResult> {
	try {
		const checkedIn = await checkIn(deps, actor, reservation._id, now);
		return { success: true, reservation: checkedIn, spaceInfo: info };
	} catch (err) {
		if (!(err instanceof ReservationError)) throw err;
		return {
			success: false,
			spaceInfo: info,
			error: { code: err.code, message: err.message, details: err.info },
			reservationSummary: summary(reservation),
			checkInOpensAt:
				err.code === "CHECK_IN_TOO_EARLY" && typeof err.info?.value === "string"
					? err.info.value
					: undefined,
		};
	}
}

/**
 * Scanning a space's code checks the person in to their booking of that
 * space today, where today is the date at the space.
 */
export async function checkInViaQR(
	deps: Deps,
	actor: Actor,
	token: string,
	now: Date = new Date(),
): Promise<QRCheckInResult> {
	const verified = await verify(deps.db, deps.env.QR_SIGNING_SECRET, token);
	if ("error" in verified) return { success: false, error: verified.error };
	const { space } = verified;
	if (space.qr_version !== verified.payload.version) {
		return {
			success: false,
			error: {
				code: "QR_TOKEN_REVOKED",
				message: "This QR code has been regenerated. Please scan the new code.",
			},
		};
	}

	const today = todayIn(await placeRepository.getTimezone(deps.db, space.place_id), now);
	const mine = (
		await reservationRepository.getBySpaceId(deps.db, space._id, { date: today })
	).filter(
		(r) =>
			r.status === "confirmed" &&
			(r.organizer.user_id === actor.user.id ||
				r.attendees?.some((a) => a.user_id === actor.user.id)),
	);
	const info = await spaceInfo(deps.db, space);
	if (mine.length === 0) {
		return {
			success: false,
			spaceInfo: info,
			error: { code: "QR_NO_RESERVATION", message: "No active reservation found for this space." },
		};
	}
	if (mine.length === 1) return attempt(deps, actor, mine[0] as Reservation, info, now);
	return {
		success: false,
		spaceInfo: info,
		disambiguate: mine.map(summary),
		error: {
			code: "QR_MULTIPLE_RESERVATIONS",
			message: "Multiple reservations found. Please select one.",
		},
	};
}

export async function checkInViaQRWithReservation(
	deps: Deps,
	actor: Actor,
	token: string,
	reservationId: string,
	now: Date = new Date(),
): Promise<QRCheckInResult> {
	const verified = await verify(deps.db, deps.env.QR_SIGNING_SECRET, token);
	if ("error" in verified) {
		return {
			success: false,
			error: verified.error.code === "QR_ORG_MISMATCH" ? INVALID : verified.error,
		};
	}
	const info = await spaceInfo(deps.db, verified.space);
	const selected = await reservationRepository.getById(deps.db, reservationId);
	if (!selected || selected.space_id !== verified.space._id) {
		return {
			success: false,
			spaceInfo: info,
			error: {
				code: "RESERVATION_NOT_FOUND",
				message: `Reservation '${reservationId}' not found`,
			},
		};
	}
	return attempt(deps, actor, selected, info, now);
}

export async function verifyQRTokenInfo(
	db: Db,
	secret: string | undefined,
	token: string,
): Promise<{ valid: boolean; spaceInfo?: SpaceInfo; error?: QRError }> {
	const verified = await verify(db, secret, token);
	if ("error" in verified) return { valid: false, error: verified.error };
	return { valid: true, spaceInfo: await spaceInfo(db, verified.space) };
}

/** Finds the space whose printed code this is and returns a fresh token for it. */
export async function lookupShortCode(
	db: Db,
	secret: string | undefined,
	shortCode: string,
): Promise<{ valid: boolean; token?: string; error?: QRError }> {
	if (!secret) return { valid: false, error: UNAVAILABLE };
	const wanted = shortCode.trim().toUpperCase();
	for (const space of await spaceRepository.getAll(db)) {
		const identity = { orgId: INSTALL_ID, resourceId: space._id, version: space.qr_version };
		if ((await generateShortCode(identity, secret)) === wanted) {
			return { valid: true, token: await generateQRToken(identity, secret) };
		}
	}
	return {
		valid: false,
		error: { code: "QR_SHORT_CODE_INVALID", message: "Invalid code. Please check and try again." },
	};
}
