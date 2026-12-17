import { type SearchUser, UserSearchCombobox } from "@/components/ui/UserSearchCombobox";
import { usersApi } from "@/lib/api";
import { getUserDisplayName } from "@/lib/user-utils";
import { useQuery } from "@tanstack/react-query";
import { useCallback } from "react";

interface UserSelectorProps {
	/** Selected user ID (null for "Yourself") */
	value: string | null;
	/** Callback when user selection changes */
	onChange: (userId: string | null) => void;
	/** Placeholder text when no user selected */
	placeholder?: string;
	/** Currently logged in user (to show "Yourself" option) */
	currentUserId: string;
}

/**
 * UserSelector - Search and select a single user for delegate booking.
 *
 * Shows a search input that queries users as you type.
 * When a user is selected, replaces the input with a selected-user card.
 * Thin wrapper around UserSearchCombobox.
 */
export function UserSelector({
	value,
	onChange,
	placeholder = "Search users...",
	currentUserId,
}: UserSelectorProps) {
	// Fetch selected user info for display
	const { data: selectedUser } = useQuery({
		queryKey: ["users", value],
		queryFn: () => usersApi.getById(value as string),
		enabled: !!value && value !== currentUserId,
	});

	const handleSelect = useCallback(
		(user: SearchUser) => {
			onChange(user._id);
		},
		[onChange],
	);

	const handleClear = useCallback(() => {
		onChange(null);
	}, [onChange]);

	const getDisplayName = useCallback(
		(user: {
			firstName?: string;
			lastName?: string;
			name?: string;
			email: string;
		}) => getUserDisplayName(user),
		[],
	);

	return (
		<UserSearchCombobox
			browseFirst
			onSelect={handleSelect}
			excludeUserIds={[currentUserId]}
			placeholder={placeholder}
			showInput={!(value && selectedUser)}
			inputClassName="w-full px-3 py-2 border border-border rounded-xl bg-card text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-colors"
			renderSelected={
				value && selectedUser
					? () => (
							<div className="flex items-center gap-2 px-3 py-2 border border-border rounded-xl bg-muted/50">
								<div className="w-6 h-6 rounded-full bg-muted flex items-center justify-center text-xs font-medium text-muted-foreground overflow-hidden">
									{selectedUser.avatar?.url ? (
										<img
											src={selectedUser.avatar.url}
											crossOrigin="anonymous"
											alt=""
											className="w-full h-full object-cover"
										/>
									) : (
										getDisplayName(selectedUser).charAt(0).toUpperCase()
									)}
								</div>
								<span className="flex-1 text-sm text-foreground">
									{getDisplayName(selectedUser)}
								</span>
								<button
									type="button"
									onClick={handleClear}
									className="p-0.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
									aria-label="Clear selection"
								>
									<svg
										className="w-4 h-4"
										fill="none"
										viewBox="0 0 24 24"
										stroke="currentColor"
										aria-hidden="true"
									>
										<path
											strokeLinecap="round"
											strokeLinejoin="round"
											strokeWidth={2}
											d="M6 18L18 6M6 6l12 12"
										/>
									</svg>
								</button>
							</div>
						)
					: undefined
			}
		/>
	);
}
