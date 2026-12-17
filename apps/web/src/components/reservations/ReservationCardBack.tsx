import { formatTime } from "@/lib/time-format";
import { ChevronLeftIcon } from "../icons";
import type { ReservationCardData } from "./types";

interface ReservationCardBackProps {
	reservation: ReservationCardData;
	onFlipBack: () => void;
}

function MetadataSection({
	title,
	children,
}: {
	title: string;
	children: React.ReactNode;
}) {
	return (
		<div className="mb-3 last:mb-0">
			<h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1.5">
				{title}
			</h4>
			<div className="space-y-1">{children}</div>
		</div>
	);
}

function MetadataField({
	label,
	value,
	mono = false,
}: {
	label: string;
	value: string;
	mono?: boolean;
}) {
	return (
		<div className="flex items-baseline gap-2">
			<span className="text-xs text-muted-foreground w-20 flex-shrink-0">{label}</span>
			<span className={`text-xs text-foreground truncate ${mono ? "font-mono" : ""}`}>{value}</span>
		</div>
	);
}

function formatDateTime(isoString: string): string {
	const date = new Date(isoString);
	return date.toLocaleString("en-US", {
		month: "short",
		day: "numeric",
		year: "numeric",
		hour: "numeric",
		minute: "2-digit",
		hour12: true,
	});
}

function formatSource(source: string): string {
	const sourceMap: Record<string, string> = {
		app: "App",
		google_calendar: "Google Calendar",
		kiosk: "Kiosk",
		walk_in: "Walk-in",
	};
	return sourceMap[source] ?? source;
}

function formatCheckInStatus(status: string): string {
	const statusMap: Record<string, string> = {
		not_required: "Optional",
		pending: "Pending",
		checked_in: "Checked in",
		checked_out: "Checked out",
		auto_released: "Auto-released",
		no_show: "No-show",
	};
	return statusMap[status] ?? status;
}

/**
 * Back side of the reservation flip card showing metadata
 */
export function ReservationCardBack({ reservation, onFlipBack }: ReservationCardBackProps) {
	const organizerDisplay =
		reservation.organizer.user_id === reservation.created_by
			? "Same as creator"
			: (reservation.organizer.display_name ?? reservation.organizer.email);

	return (
		<div className="w-full flex flex-col text-sm">
			{/* Back button */}
			<button
				type="button"
				onClick={onFlipBack}
				className="flex items-center gap-1 text-muted-foreground hover:text-foreground mb-2 transition-colors"
				aria-label="Flip back to summary"
			>
				<ChevronLeftIcon className="w-4 h-4" />
				<span className="text-xs">Back</span>
			</button>

			{/* Metadata sections - no scroll, expand to fit */}
			<div className="space-y-2">
				<MetadataSection title="Booking Details">
					<MetadataField
						label="Created by"
						value={reservation.organizer.display_name ?? reservation.organizer.email}
					/>
					<MetadataField label="Created at" value={formatDateTime(reservation.created_at)} />
					<MetadataField label="Organizer" value={organizerDisplay} />
					<MetadataField label="Source" value={formatSource(reservation.source)} />
					<MetadataField label="ID" value={`${reservation._id.slice(0, 12)}...`} mono />
				</MetadataSection>

				<MetadataSection title="Check-in">
					<MetadataField label="Status" value={formatCheckInStatus(reservation.check_in_status)} />
					{reservation.checked_in_at && (
						<MetadataField label="Checked in" value={formatTime(reservation.checked_in_at)} />
					)}
					{reservation.checked_out_at && (
						<MetadataField label="Checked out" value={formatTime(reservation.checked_out_at)} />
					)}
				</MetadataSection>
			</div>
		</div>
	);
}
