// Main component
export { ReservationCard } from "./ReservationCard";
export { CheckInBanner } from "./CheckInBanner";
export { canCheckInNow, getCheckInWindow } from "./check-in-eligibility";

// Sub-components (for custom layouts)
export { ReservationCardFront } from "./ReservationCardFront";
export { ReservationCardBack } from "./ReservationCardBack";
export { StatusBadge } from "./StatusBadge";
export { CheckInIndicator } from "./CheckInIndicator";
export { SpaceTypeIcon } from "./SpaceTypeIcon";

// Types
export type {
	ReservationCardData,
	ReservationStatus,
	CheckInStatus,
	Organizer,
	SpaceInfo,
	SpaceTypeInfo,
	LocationInfo,
} from "./types";
