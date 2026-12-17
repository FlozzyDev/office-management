import type {
	BookingPolicyFields,
	Reservation,
	Space,
	SpaceType,
	WorkingHoursConfig,
} from "@/lib/api";
import type { SelectedAttendee } from "../AttendeeSelector";

/**
 * Shared props passed from ReservationModal to each booking tab.
 * Contains all the common state that the parent manages.
 */
export interface SharedBookingProps {
	space: Space;
	spaceType: SpaceType | null;
	/** Fully resolved booking policy (already merged with defaults) */
	policy: Required<BookingPolicyFields>;
	selectedDate: string;
	isAllDay: boolean;
	isAllDayOnly: boolean;
	isTimedOnly: boolean;
	title: string;
	isBookingForOther: boolean;
	organizerUserId: string | null;
	attendees: SelectedAttendee[];
	workingHoursConfig?: WorkingHoursConfig;
	weekStartDay: "sunday" | "monday";
	defaultStartTime: string;
	defaultDurationMinutes: number;
	isMeetingRoom: boolean;
	spaceTypeName: string;
	onSuccess: (reservation: Reservation) => void;
	/** Called when Cancel button is clicked */
	onCancel: () => void;
	/** Whether this mutation (or any sibling) is pending - used to disable cancel button */
	onPendingChange?: (isPending: boolean) => void;
}
