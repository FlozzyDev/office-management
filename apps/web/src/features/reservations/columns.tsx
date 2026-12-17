import type { ColumnDef } from "@/components/data-table";
import type { ReservationCardData } from "@/components/reservations";
import { parseLocalDate } from "@/lib/utils";

/**
 * Time range cell - displays start/end times or "All Day"
 */
function TimeRangeCell({ reservation }: { reservation: ReservationCardData }) {
	if (reservation.is_all_day) {
		return <span className="text-muted-foreground">All Day</span>;
	}

	const formatTime = (dateTime: string | undefined) => {
		if (!dateTime) return "-";
		const date = new Date(dateTime);
		return date.toLocaleTimeString("en-US", {
			hour: "numeric",
			minute: "2-digit",
			hour12: true,
		});
	};

	const startTime = formatTime(reservation.start_datetime);
	const endTime = formatTime(reservation.end_datetime);

	return (
		<div className="text-sm">
			<span className="text-foreground">{startTime}</span>
			<span className="text-muted-foreground/50 mx-1">-</span>
			<span className="text-muted-foreground">{endTime}</span>
		</div>
	);
}

/**
 * Date cell - displays the reservation date
 */
function DateCell({ reservation }: { reservation: ReservationCardData }) {
	const dateStr = reservation.date;
	if (!dateStr) return <span className="text-muted-foreground">-</span>;

	const date = parseLocalDate(dateStr);

	return (
		<span className="text-muted-foreground text-sm inline-flex items-center gap-1.5">
			{date.toLocaleDateString(undefined, {
				weekday: "short",
				month: "short",
				day: "numeric",
			})}
		</span>
	);
}

/**
 * Space cell - displays space name, label, and type
 */
function SpaceCell({ reservation }: { reservation: ReservationCardData }) {
	const displayName = reservation.space.label || reservation.space.name;
	const spaceTypeName = reservation.spaceType.name;

	return (
		<div className="min-w-0">
			<div className="font-medium text-foreground truncate">{displayName}</div>
			{spaceTypeName && (
				<div className="text-xs text-muted-foreground truncate">{spaceTypeName}</div>
			)}
		</div>
	);
}

/**
 * User cell - displays organizer name/email
 */
function UserCell({ reservation }: { reservation: ReservationCardData }) {
	const displayName =
		reservation.organizer.display_name || reservation.organizer.email.split("@")[0];
	const email = reservation.organizer.email;
	const showEmail = displayName !== email && displayName !== email.split("@")[0];

	return (
		<div className="min-w-0">
			<div className="font-medium text-foreground truncate">{displayName}</div>
			{showEmail && <div className="text-xs text-muted-foreground truncate">{email}</div>}
		</div>
	);
}

/**
 * Location cell - displays building and floor
 */
function LocationCell({ reservation }: { reservation: ReservationCardData }) {
	const building = reservation.location.building.name;
	const floor = reservation.location.floor.name;

	return (
		<div className="text-sm text-muted-foreground truncate" title={`${building} > ${floor}`}>
			<span className="text-muted-foreground/70">{building}</span>
			<span className="text-muted-foreground/30 mx-1">&gt;</span>
			<span>{floor}</span>
		</div>
	);
}

/**
 * Time cell - displays a single timestamp as localized time (e.g., "9:15 AM")
 */
function TimeCell({ time }: { time?: string }) {
	if (!time) return <span className="text-muted-foreground">-</span>;
	const date = new Date(time);
	return (
		<span className="text-sm text-foreground">
			{date.toLocaleTimeString("en-US", {
				hour: "numeric",
				minute: "2-digit",
				hour12: true,
			})}
		</span>
	);
}

/**
 * Created date cell
 */
function CreatedDateCell({ reservation }: { reservation: ReservationCardData }) {
	if (!reservation.created_at) {
		return <span className="text-muted-foreground">-</span>;
	}
	const date = new Date(reservation.created_at);
	return (
		<span className="text-muted-foreground text-sm">
			{date.toLocaleDateString(undefined, {
				year: "numeric",
				month: "short",
				day: "numeric",
			})}
		</span>
	);
}

/**
 * Create reservation table columns
 */
export function createReservationColumns(): ColumnDef<ReservationCardData>[] {
	return [
		{
			id: "date",
			header: "Date",
			sortable: true,
			sortKey: "start",
			width: "130px",
			cell: (reservation) => <DateCell reservation={reservation} />,
		},
		{
			id: "time",
			header: "Time",
			sortable: false,
			width: "130px",
			cell: (reservation) => <TimeRangeCell reservation={reservation} />,
		},
		{
			id: "space",
			header: "Space",
			sortable: true,
			sortKey: "space.name",
			minWidth: "120px",
			cell: (reservation) => <SpaceCell reservation={reservation} />,
		},
		{
			id: "user",
			header: "User",
			sortable: true,
			sortKey: "organizer.name",
			minWidth: "120px",
			cell: (reservation) => <UserCell reservation={reservation} />,
		},
		{
			id: "location",
			header: "Location",
			sortable: true,
			sortKey: "location.floor.name",
			minWidth: "150px",
			cell: (reservation) => <LocationCell reservation={reservation} />,
		},
		{
			id: "checkIn",
			header: "Check-in",
			sortable: true,
			sortKey: "checked_in_at",
			width: "120px",
			cell: (reservation) => <TimeCell time={reservation.checked_in_at} />,
		},
		{
			id: "checkOut",
			header: "Check-out",
			sortable: true,
			sortKey: "checked_out_at",
			width: "120px",
			cell: (reservation) => <TimeCell time={reservation.checked_out_at} />,
		},
		{
			id: "createdAt",
			header: "Created",
			sortable: true,
			defaultHidden: true,
			width: "100px",
			cell: (reservation) => <CreatedDateCell reservation={reservation} />,
		},
	];
}

// Re-export individual cell components for potential reuse
export { TimeRangeCell, DateCell, SpaceCell, UserCell, LocationCell, TimeCell, CreatedDateCell };
