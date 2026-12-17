/**
 * ReservationEditModal - Modal for editing an existing reservation.
 *
 * Pre-populated with reservation data.
 */

import { Button, Spinner } from "@/components";
import type { ReservationCardData } from "@/components/reservations";
import type { ReservationAttendee, WorkingHoursConfig } from "@/lib/api";
import { cn } from "@/lib/utils";
import { type TimeOption, generateOfficeTimeOptions } from "@/lib/working-days";
import { X } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type { EditFormData } from "../../hooks/useReservationEdit";
import { AttendeeSelector, type SelectedAttendee } from "./AttendeeSelector";

interface ReservationEditModalProps {
	reservation: ReservationCardData;
	isOpen: boolean;
	onClose: () => void;
	onSave: (formData: EditFormData) => void;
	isLoading?: boolean;
	/** Site timezone for time display/conversion */
	siteTimezone?: string;
	/** Working hours config for restricting time pickers */
	workingHoursConfig?: WorkingHoursConfig;
}

/** Extract HH:MM from a datetime string in a specific timezone */
function extractTime(dateTimeStr: string | undefined, timezone?: string): string {
	if (!dateTimeStr) return "09:00";
	const date = new Date(dateTimeStr);
	const parts = date
		.toLocaleTimeString("en-GB", {
			hour: "2-digit",
			minute: "2-digit",
			hour12: false,
			...(timezone ? { timeZone: timezone } : {}),
		})
		.split(":");
	return `${parts[0]}:${parts[1]}`;
}

export function ReservationEditModal({
	reservation,
	isOpen,
	onClose,
	onSave,
	isLoading = false,
	siteTimezone,
	workingHoursConfig,
}: ReservationEditModalProps) {
	const tz = siteTimezone ?? "UTC";

	// Form state
	const [title, setTitle] = useState(reservation.title ?? "");
	const [isAllDay, setIsAllDay] = useState(reservation.is_all_day);
	const [date, setDate] = useState(reservation.date);
	const [startTime, setStartTime] = useState(extractTime(reservation.start_datetime, tz));
	const [endTime, setEndTime] = useState(extractTime(reservation.end_datetime, tz));
	const [attendees, setAttendees] = useState<SelectedAttendee[]>(
		() =>
			reservation.attendees?.map((a) => ({
				user_id: a.user_id ?? "",
				email: a.email,
				display_name: a.display_name ?? a.email,
				avatar: a.avatar,
			})) ?? [],
	);

	// Reset form when reservation changes
	useEffect(() => {
		setTitle(reservation.title ?? "");
		setIsAllDay(reservation.is_all_day);
		setDate(reservation.date);
		setStartTime(extractTime(reservation.start_datetime, tz));
		setEndTime(extractTime(reservation.end_datetime, tz));
		setAttendees(
			reservation.attendees?.map((a) => ({
				user_id: a.user_id ?? "",
				email: a.email,
				display_name: a.display_name ?? a.email,
				avatar: a.avatar,
			})) ?? [],
		);
	}, [reservation, tz]);

	const showAttendees = reservation.spaceType.category === "room";

	// Filtered start time options based on office hours
	const startTimeOptions = useMemo<TimeOption[]>(
		() => generateOfficeTimeOptions(date, workingHoursConfig, "start"),
		[date, workingHoursConfig],
	);

	// Filtered end time options based on office hours + selected start time
	const endTimeOptions = useMemo<TimeOption[]>(
		() => generateOfficeTimeOptions(date, workingHoursConfig, "end", startTime),
		[date, workingHoursConfig, startTime],
	);

	// Auto-adjust startTime when date changes and current value falls outside office hours
	useEffect(() => {
		if (startTimeOptions.length === 0) return;
		const isValid = startTimeOptions.some((opt) => opt.value === startTime);
		if (!isValid) {
			setStartTime(startTimeOptions[0].value);
		}
	}, [startTimeOptions, startTime]);

	// Auto-adjust endTime when it falls outside available options
	useEffect(() => {
		if (endTimeOptions.length === 0) return;
		const isValid = endTimeOptions.some((opt) => opt.value === endTime);
		if (!isValid) {
			// Snap to last valid end time
			setEndTime(endTimeOptions[endTimeOptions.length - 1].value);
		}
	}, [endTimeOptions, endTime]);

	const handleSave = useCallback(() => {
		const formAttendees: ReservationAttendee[] | undefined = showAttendees
			? attendees.map((a) => ({
					user_id: a.user_id || undefined,
					email: a.email,
					display_name: a.display_name,
					response_status: "needs_action" as const,
				}))
			: undefined;

		onSave({
			title: title || undefined,
			isAllDay,
			date,
			startTime,
			endTime,
			attendees: formAttendees,
			timezone: tz,
		});
	}, [title, isAllDay, date, startTime, endTime, attendees, showAttendees, tz, onSave]);

	if (!isOpen) return null;

	return (
		<div className="fixed inset-0 z-50 flex items-center justify-center">
			{/* Backdrop */}
			<div
				className="absolute inset-0 bg-black/50"
				onClick={onClose}
				onKeyDown={(e) => e.key === "Escape" && onClose()}
			/>

			{/* Modal — wide two-column for meeting rooms (attendees right), narrow otherwise */}
			<div
				className={cn(
					"relative bg-card rounded-2xl shadow-xl w-full mx-4 max-h-[90vh] flex flex-col overflow-hidden",
					showAttendees ? "max-w-3xl" : "max-w-md",
				)}
			>
				{/* Header */}
				<div className="px-6 py-4 border-b border-border flex items-center justify-between">
					<div>
						<h2 className="text-lg font-semibold text-foreground">Edit Reservation</h2>
						<p className="text-xs text-muted-foreground mt-0.5">
							{reservation.space.label || reservation.space.name} &middot;{" "}
							{reservation.spaceType.name}
						</p>
					</div>
					<button
						type="button"
						onClick={onClose}
						className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground"
					>
						<X className="w-4 h-4" aria-hidden="true" />
					</button>
				</div>

				{/* Body — columns scroll independently on sm+; stacked below sm */}
				<div className="flex flex-col sm:flex-row flex-1 min-h-0 overflow-y-auto sm:overflow-hidden">
					{/* LEFT: form */}
					<div className="px-6 py-4 space-y-4 min-w-0 sm:flex-1 sm:overflow-y-auto">
						{/* Title */}
						<div>
							<label
								htmlFor="edit-title"
								className="block text-sm font-medium text-foreground mb-1.5"
							>
								Title <span className="text-muted-foreground font-normal">(optional)</span>
							</label>
							<input
								id="edit-title"
								type="text"
								value={title}
								onChange={(e) => setTitle(e.target.value)}
								placeholder="Add a title..."
								className="w-full px-3 py-2 border border-border rounded-xl bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-colors text-sm"
							/>
						</div>

						{/* Booking Type toggle */}
						<div>
							<span className="block text-sm font-medium text-foreground mb-1.5">Booking Type</span>
							<div className="flex gap-2">
								<button
									type="button"
									onClick={() => setIsAllDay(true)}
									className={`flex-1 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
										isAllDay
											? "bg-primary-500 text-white"
											: "bg-muted text-foreground hover:bg-muted/80"
									}`}
								>
									All Day
								</button>
								<button
									type="button"
									onClick={() => setIsAllDay(false)}
									className={`flex-1 px-3 py-2 rounded-xl text-sm font-medium transition-colors ${
										!isAllDay
											? "bg-primary-500 text-white"
											: "bg-muted text-foreground hover:bg-muted/80"
									}`}
								>
									Timed
								</button>
							</div>
						</div>

						{/* Date */}
						<div>
							<label
								htmlFor="edit-date"
								className="block text-sm font-medium text-foreground mb-1.5"
							>
								Date
							</label>
							<input
								id="edit-date"
								type="date"
								value={date}
								onChange={(e) => setDate(e.target.value)}
								className="w-full px-3 py-2 border border-border rounded-xl bg-card text-foreground focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-colors text-sm"
							/>
						</div>

						{/* Start/End Time (timed only) */}
						{!isAllDay && (
							<div className="grid grid-cols-2 gap-4">
								<div>
									<label
										htmlFor="edit-start-time"
										className="block text-sm font-medium text-foreground mb-1.5"
									>
										Start Time
									</label>
									<select
										id="edit-start-time"
										value={startTime}
										onChange={(e) => setStartTime(e.target.value)}
										className="w-full px-3 py-2 bg-muted border border-border rounded-xl text-foreground focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
									>
										{startTimeOptions.map((opt) => (
											<option key={opt.value} value={opt.value}>
												{opt.label}
											</option>
										))}
									</select>
								</div>
								<div>
									<label
										htmlFor="edit-end-time"
										className="block text-sm font-medium text-foreground mb-1.5"
									>
										End Time
									</label>
									<select
										id="edit-end-time"
										value={endTime}
										onChange={(e) => setEndTime(e.target.value)}
										className="w-full px-3 py-2 bg-muted border border-border rounded-xl text-foreground focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
									>
										{endTimeOptions.map((opt) => (
											<option key={opt.value} value={opt.value}>
												{opt.label}
											</option>
										))}
									</select>
								</div>
							</div>
						)}
					</div>

					{/* RIGHT: attendees (meeting rooms only) */}
					{showAttendees && (
						<div className="px-6 py-4 border-t border-border sm:w-80 sm:shrink-0 sm:border-t-0 sm:border-l sm:overflow-y-auto">
							<AttendeeSelector
								attendees={attendees}
								onChange={setAttendees}
								currentUserId={reservation.organizer.user_id}
							/>
						</div>
					)}
				</div>

				{/* Footer */}
				<div className="flex items-center justify-end gap-3 px-6 py-4 border-t border-border">
					<Button type="button" variant="outline" onClick={onClose} disabled={isLoading}>
						Cancel
					</Button>
					<Button type="button" variant="primary" onClick={handleSave} disabled={isLoading}>
						{isLoading ? (
							<>
								<Spinner size="sm" className="mr-2" />
								Saving...
							</>
						) : (
							"Save Changes"
						)}
					</Button>
				</div>
			</div>
		</div>
	);
}
