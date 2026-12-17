import type { ReservationStatus } from "./types";
import { RESERVATION_STATUS } from "@/lib/status-colors";

interface StatusBadgeProps {
	status: ReservationStatus;
}

const STATUS_STYLES: Record<ReservationStatus, string> = {
	confirmed: RESERVATION_STATUS.confirmed.badge,
	tentative: RESERVATION_STATUS.tentative.badge,
	cancelled: RESERVATION_STATUS.cancelled.badge,
};

/**
 * Status pill badge for reservation status
 */
export function StatusBadge({ status }: StatusBadgeProps) {
	const styles = STATUS_STYLES[status] ?? STATUS_STYLES.confirmed;

	return <span className={`text-xs px-2 py-0.5 rounded-full ${styles}`}>{status}</span>;
}
