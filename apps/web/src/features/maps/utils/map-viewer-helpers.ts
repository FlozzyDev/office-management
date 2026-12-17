/**
 * Helper functions used by the map viewer and its hooks.
 *
 * Re-exported from `@app/map-core`: the reservation-time predicates and
 * the initials-avatar fallback.
 */

export {
	parseDateTime,
	isReservationActiveAt,
	doesReservationOverlapRange,
	getUserInitialsAvatarUrl,
} from "@app/map-core";
