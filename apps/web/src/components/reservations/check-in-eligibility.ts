/**
 * Check-in window rules — moved to @app/map-core (`check-in.ts`) so the
 * mobile Bookings / booking-details / map sheet gate their Check In and
 * Check Out buttons with the exact same rules (and the tests moved with it).
 * This file survives as a re-export shim for the existing import sites.
 */
export {
	type CheckInEligibilityInput,
	type CheckInWindowState,
	canCheckInNow,
	canCheckOutNow,
	getCheckInWindow,
	getEffectiveCheckOutAt,
} from "@app/map-core";
