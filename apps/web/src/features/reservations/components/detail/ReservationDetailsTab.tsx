import { Button } from "@/components";
import type { ReservationCardData } from "@/components/reservations";
import { UserAvatar } from "@/features/users/components/shared/UserAvatar";

interface ReservationDetailsTabProps {
	reservation: ReservationCardData;
	checkInDisplay: { label: string; color: string } | null;
	formatDate: () => string;
	formatTimeRange: () => string;
	getStatusColor: () => string;
	onEdit?: (reservation: ReservationCardData) => void;
}

export function ReservationDetailsTab({
	reservation,
	checkInDisplay,
	formatDate,
	formatTimeRange,
	getStatusColor,
	onEdit: _onEdit,
}: ReservationDetailsTabProps) {
	const organizerName = reservation.organizer.display_name || reservation.organizer.email;
	const organizerEmail = reservation.organizer.email;

	const createdByName =
		reservation.created_by_user?.display_name || reservation.created_by_user?.email;
	const createdByEmail = reservation.created_by_user?.email;

	return (
		<div className="space-y-6 p-4">
			{/* Space & Location */}
			<div>
				<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
					Space
				</h3>
				<div className="bg-muted/50 rounded-lg p-3">
					<div className="font-medium text-foreground">
						{reservation.space.label || reservation.space.name}
					</div>
					<div className="text-sm text-muted-foreground mt-1">{reservation.spaceType.name}</div>
					<div className="text-sm text-muted-foreground mt-1">
						{reservation.location.building.name} &gt; {reservation.location.floor.name}
					</div>
				</div>
			</div>

			{/* Date */}
			<div>
				<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
					Date
				</h3>
				<div className="text-sm text-foreground">{formatDate()}</div>
			</div>

			{/* Time */}
			<div>
				<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
					Time
				</h3>
				<div className="text-sm text-foreground">{formatTimeRange()}</div>
			</div>

			{/* Status */}
			<div>
				<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
					Status
				</h3>
				<div className="flex items-center gap-2">
					<span className={`px-2 py-1 text-xs font-medium rounded-full ${getStatusColor()}`}>
						{reservation.status.charAt(0).toUpperCase() + reservation.status.slice(1)}
					</span>
					{checkInDisplay && (
						<span className={`text-xs font-medium ${checkInDisplay.color}`}>
							{checkInDisplay.label}
						</span>
					)}
				</div>
			</div>

			{/* Organizer */}
			<div>
				<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
					Organizer
				</h3>
				<div className="flex items-center gap-2">
					<UserAvatar
						name={reservation.organizer.display_name}
						email={organizerEmail}
						avatar={reservation.organizer.avatar}
						size="sm"
						className="flex-shrink-0"
					/>
					<div className="min-w-0">
						<div className="text-sm text-foreground truncate">{organizerName}</div>
						{reservation.organizer.display_name && (
							<div className="text-xs text-muted-foreground truncate">{organizerEmail}</div>
						)}
					</div>
				</div>
			</div>

			{/* Created By (when different from organizer) */}
			{reservation.created_by_user &&
				reservation.created_by_user.user_id !== reservation.organizer?.user_id && (
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Created By
						</h3>
						<div className="flex items-center gap-2">
							<UserAvatar
								name={reservation.created_by_user.display_name}
								email={createdByEmail}
								avatar={reservation.created_by_user.avatar}
								size="sm"
								className="flex-shrink-0"
							/>
							<div className="min-w-0">
								<div className="text-sm text-foreground truncate">{createdByName}</div>
								{reservation.created_by_user.display_name && (
									<div className="text-xs text-muted-foreground truncate">{createdByEmail}</div>
								)}
							</div>
						</div>
					</div>
				)}

			{/* Title (if present) */}
			{reservation.title && (
				<div>
					<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
						Title
					</h3>
					<div className="text-sm text-foreground">{reservation.title}</div>
				</div>
			)}

			{/* Attendees */}
			{reservation.attendees && reservation.attendees.length > 0 && (
				<div>
					<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
						Attendees ({reservation.attendees.length})
					</h3>
					<div className="space-y-1.5">
						{reservation.attendees.map((attendee) => (
							<div key={attendee.user_id || attendee.email} className="flex items-center gap-2">
								<UserAvatar
									name={attendee.display_name}
									email={attendee.email}
									avatar={attendee.avatar}
									size="sm"
									className="flex-shrink-0"
								/>
								<div className="min-w-0">
									<div className="text-sm text-foreground truncate">
										{attendee.display_name || attendee.email}
									</div>
									{attendee.display_name && (
										<div className="text-xs text-muted-foreground truncate">{attendee.email}</div>
									)}
								</div>
							</div>
						))}
					</div>
				</div>
			)}

			{/* Metadata */}
			<div>
				<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
					Details
				</h3>
				<div className="space-y-2 text-sm">
					<div className="flex justify-between">
						<span className="text-muted-foreground">Source</span>
						<span className="text-foreground capitalize">{reservation.source}</span>
					</div>
					<div className="flex justify-between">
						<span className="text-muted-foreground">Created</span>
						<span className="text-foreground">
							{new Date(reservation.created_at).toLocaleDateString()}
						</span>
					</div>
					{reservation.checked_in_at && (
						<div className="flex justify-between">
							<span className="text-muted-foreground">Checked In</span>
							<span className="text-foreground">
								{new Date(reservation.checked_in_at).toLocaleString("en-US")}
							</span>
						</div>
					)}
					{reservation.checked_out_at && (
						<div className="flex justify-between">
							<span className="text-muted-foreground">Checked Out</span>
							<span className="text-foreground">
								{new Date(reservation.checked_out_at).toLocaleString("en-US")}
							</span>
						</div>
					)}
				</div>
			</div>

			{/* Reservation ID */}
			<div>
				<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
					Reservation ID
				</h3>
				<div className="text-xs font-mono text-muted-foreground bg-muted rounded px-2 py-1 break-all">
					{reservation._id}
				</div>
			</div>

			{/* Action buttons */}
			<div className="pt-4 border-t border-border space-y-2">
				{/* View on Map */}
				<Button
					variant="outline"
					className="w-full"
					onClick={() => {
						const date = reservation.date;
						window.location.href = `/maps/${reservation.location.floor._id}?date=${date}&highlight=${reservation.space._id}`;
					}}
				>
					<svg
						className="w-4 h-4 mr-2"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth={2}
							d="M9 20l-5.447-2.724A1 1 0 013 16.382V5.618a1 1 0 011.447-.894L9 7m0 13l6-3m-6 3V7m6 10l4.553 2.276A1 1 0 0021 18.382V7.618a1 1 0 00-.553-.894L15 4m0 13V4m0 0L9 7"
						/>
					</svg>
					View on Map
				</Button>
			</div>
		</div>
	);
}
