/**
 * Centralized Status Colors
 *
 * This module provides consistent status color classes throughout the application.
 * To change the color scheme, update the values here - all components using these
 * will automatically reflect the changes.
 *
 * Color Philosophy (COZY1.0):
 * - positive: Sage green (available, active, success, confirmed)
 * - warning: Amber (pending, booked, tentative)
 * - negative: Terracotta (error, blocked, cancelled, unavailable)
 * - neutral: Warm gray (inactive, not required)
 * - info: Warm blue (informational, checked out)
 */

/**
 * Core semantic status colors
 *
 * Each status has multiple variants for different UI contexts:
 * - text: Just the text color (for inline text)
 * - badge: Background + text for badges/pills
 * - badgeSubtle: Softer badge variant
 * - indicator: Small dot/circle indicator
 * - border: Border color
 * - bg: Background color with transparency
 */
export const STATUS_COLORS = {
	positive: {
		text: "text-pop-600",
		textHover: "hover:text-pop-700",
		badge: "bg-pop-100 text-pop-700",
		badgeSubtle: "bg-pop-50 text-pop-600",
		indicator: "bg-pop-500",
		indicatorPulse: "bg-pop-500 animate-pulse",
		border: "border-pop-500",
		borderSubtle: "border-pop-200",
		ring: "ring-pop-500/20",
		bg: "bg-pop-500/10",
		bgSolid: "bg-pop-500",
	},
	warning: {
		text: "text-orange-600",
		textHover: "hover:text-orange-700",
		badge: "bg-orange-100 text-orange-700",
		badgeSubtle: "bg-orange-50 text-orange-600",
		indicator: "bg-orange-500",
		indicatorPulse: "bg-orange-500 animate-pulse",
		border: "border-orange-500",
		borderSubtle: "border-orange-200",
		ring: "ring-orange-500/20",
		bg: "bg-orange-500/10",
		bgSolid: "bg-orange-500",
	},
	negative: {
		text: "text-red-600",
		textHover: "hover:text-red-700",
		badge: "bg-red-100 text-red-700",
		badgeSubtle: "bg-red-50 text-red-600",
		indicator: "bg-red-500",
		indicatorPulse: "bg-red-500 animate-pulse",
		border: "border-red-500",
		borderSubtle: "border-red-200",
		ring: "ring-red-500/20",
		bg: "bg-red-500/10",
		bgSolid: "bg-red-500",
	},
	neutral: {
		text: "text-gray-600",
		textHover: "hover:text-gray-700",
		badge: "bg-gray-100 text-gray-700",
		badgeSubtle: "bg-gray-50 text-gray-600",
		indicator: "bg-gray-500",
		indicatorPulse: "bg-gray-500",
		border: "border-gray-500",
		borderSubtle: "border-gray-200",
		ring: "ring-gray-500/20",
		bg: "bg-gray-500/10",
		bgSolid: "bg-gray-500",
	},
	// Info status for informational badges (blue)
	info: {
		text: "text-blue-600",
		textHover: "hover:text-blue-700",
		badge: "bg-blue-100 text-blue-700",
		badgeSubtle: "bg-blue-50 text-blue-600",
		indicator: "bg-blue-500",
		indicatorPulse: "bg-blue-500 animate-pulse",
		border: "border-blue-500",
		borderSubtle: "border-blue-200",
		ring: "ring-blue-500/20",
		bg: "bg-blue-500/10",
		bgSolid: "bg-blue-500",
	},
} as const;

export type SemanticStatus = keyof typeof STATUS_COLORS;
export type StatusVariant = keyof (typeof STATUS_COLORS)[SemanticStatus];

// =============================================================================
// Domain-Specific Mappings
// =============================================================================

/**
 * User account status colors
 */
export const USER_STATUS = {
	active: STATUS_COLORS.positive,
	inactive: STATUS_COLORS.neutral,
	suspended: STATUS_COLORS.negative,
	pending: STATUS_COLORS.warning,
} as const;

/**
 * Reservation status colors
 */
export const RESERVATION_STATUS = {
	confirmed: STATUS_COLORS.positive,
	tentative: STATUS_COLORS.warning,
	cancelled: STATUS_COLORS.negative,
} as const;

/**
 * Check-in status colors
 */
export const CHECK_IN_STATUS = {
	not_required: STATUS_COLORS.neutral,
	pending: STATUS_COLORS.warning,
	checked_in: STATUS_COLORS.positive,
	checked_out: STATUS_COLORS.info,
	auto_released: STATUS_COLORS.negative,
	no_show: STATUS_COLORS.negative,
} as const;

/**
 * Space availability colors
 */
export const SPACE_AVAILABILITY = {
	available: STATUS_COLORS.positive,
	booked: STATUS_COLORS.warning,
	unavailable: STATUS_COLORS.negative,
	not_reservable: STATUS_COLORS.neutral,
} as const;

/**
 * Email verification status
 */
export const EMAIL_VERIFICATION_STATUS = {
	verified: STATUS_COLORS.positive,
	pending: STATUS_COLORS.warning,
	unverified: STATUS_COLORS.neutral,
} as const;

/**
 * Generic boolean status (for is_active, is_enabled, etc.)
 */
export const BOOLEAN_STATUS = {
	true: STATUS_COLORS.positive,
	false: STATUS_COLORS.neutral,
} as const;

// =============================================================================
// Helper Functions
// =============================================================================

/**
 * Get status color for a boolean value
 */
export function getBooleanStatusColor(value: boolean) {
	return value ? STATUS_COLORS.positive : STATUS_COLORS.neutral;
}

/**
 * Get user status color based on active/suspended state
 */
export function getUserStatusColor(active: boolean, suspended?: boolean) {
	if (suspended) return USER_STATUS.suspended;
	return active ? USER_STATUS.active : USER_STATUS.inactive;
}
