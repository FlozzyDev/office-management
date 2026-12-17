import { type SearchUser, UserSearchCombobox } from "@/components/ui/UserSearchCombobox";
import { UserAvatar } from "@/features/users/components/shared/UserAvatar";
import type { UserAvatar as UserAvatarType } from "@/lib/api";
import { getUserDisplayName } from "@/lib/user-utils";
import { X } from "lucide-react";
import { useCallback } from "react";

export interface SelectedAttendee {
	user_id: string;
	email: string;
	display_name: string;
	/** Display-only — never sent to the API (payload builders map fields explicitly). */
	avatar?: UserAvatarType;
}

interface AttendeeSelectorProps {
	attendees: SelectedAttendee[];
	onChange: (attendees: SelectedAttendee[]) => void;
	/** Exclude organizer from search results */
	currentUserId: string;
}

/**
 * AttendeeSelector - the "Invite people" panel for meeting-room reservations.
 *
 * Browse-first people picker (roster shows on focus, typing filters) with
 * the invited attendees stacked as avatar rows below the input — designed
 * to live in the reservation modals' right column (Google Calendar style).
 */
export function AttendeeSelector({ attendees, onChange, currentUserId }: AttendeeSelectorProps) {
	const attendeeIds = attendees.map((a) => a.user_id);
	const excludeUserIds = [currentUserId, ...attendeeIds];

	const handleSelect = useCallback(
		(user: SearchUser) => {
			const attendee: SelectedAttendee = {
				user_id: user._id,
				email: user.email,
				display_name: getUserDisplayName(user),
				avatar: user.avatar,
			};
			onChange([...attendees, attendee]);
		},
		[attendees, onChange],
	);

	const handleRemove = useCallback(
		(userId: string) => {
			onChange(attendees.filter((a) => a.user_id !== userId));
		},
		[attendees, onChange],
	);

	return (
		<div className="space-y-3" data-testid="attendee-selector">
			<div>
				<span className="block text-sm font-semibold text-foreground">Invite people</span>
				<span className="text-xs text-muted-foreground">
					Attendees get an invitation for this booking
				</span>
			</div>

			<UserSearchCombobox
				browseFirst
				onSelect={handleSelect}
				excludeUserIds={excludeUserIds}
				placeholder="Search people to invite..."
				dropdownMaxHeight="max-h-64"
				inputClassName="w-full px-3 py-2 border border-border rounded-xl bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-colors text-sm"
			/>

			{attendees.length === 0 ? (
				<p className="text-xs text-muted-foreground px-1">
					No attendees yet — invite someone to make it a party
				</p>
			) : (
				<div className="space-y-1">
					{attendees.map((attendee) => (
						<div
							key={attendee.user_id}
							className="flex items-center justify-between px-2 py-1.5 bg-pop-50 rounded-xl"
						>
							<div className="flex items-center gap-2 min-w-0">
								<UserAvatar
									name={attendee.display_name}
									email={attendee.email}
									avatar={attendee.avatar}
									size="sm"
								/>
								<div className="min-w-0">
									<span className="text-sm text-foreground truncate block">
										{attendee.display_name}
									</span>
									<span className="text-xs text-muted-foreground truncate block">
										{attendee.email}
									</span>
								</div>
							</div>
							<button
								type="button"
								aria-label={`Remove ${attendee.display_name}`}
								onClick={() => handleRemove(attendee.user_id)}
								className="p-1 rounded-lg text-muted-foreground hover:text-red-600 transition-colors"
							>
								<X className="w-3.5 h-3.5" />
							</button>
						</div>
					))}
				</div>
			)}
		</div>
	);
}
