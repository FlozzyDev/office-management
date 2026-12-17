import type { UserAvatar as UserAvatarType } from "@/lib/api";
import { Info } from "lucide-react";
import { useState } from "react";
import { type SearchUser, UserSearchCombobox } from "./UserSearchCombobox";

export interface UserSummary {
	_id: string;
	firstName?: string;
	lastName?: string;
	name?: string;
	email: string;
	avatar?: UserAvatarType;
	profilePicture?: string;
}

interface UserSearchInputProps {
	onSelect: (user: UserSummary) => void;
	excludeUserIds?: string[];
	placeholder?: string;
	disabled?: boolean;
}

function InfoTooltip() {
	const [isVisible, setIsVisible] = useState(false);

	return (
		<div
			className="relative"
			onMouseEnter={() => setIsVisible(true)}
			onMouseLeave={() => setIsVisible(false)}
		>
			<div className="text-muted-foreground/50 hover:text-muted-foreground cursor-help transition-colors">
				<Info className="w-4 h-4" />
			</div>
			{isVisible && (
				<div className="absolute right-0 bottom-full mb-2 px-2 py-1 text-xs text-white bg-gray-900 rounded-lg whitespace-nowrap z-50 shadow-lg">
					Enter at least 3 characters to search
					<div className="absolute right-2 top-full border-4 border-transparent border-t-gray-900" />
				</div>
			)}
		</div>
	);
}

/**
 * User search input with dropdown results.
 * Triggers search after 3+ characters, with 300ms debounce.
 * Thin wrapper around UserSearchCombobox — clears input on select.
 */
export function UserSearchInput({
	onSelect,
	excludeUserIds = [],
	placeholder = "Search for users...",
	disabled = false,
}: UserSearchInputProps) {
	const handleSelect = (user: SearchUser) => {
		const userSummary: UserSummary = {
			_id: user._id,
			firstName: user.firstName,
			lastName: user.lastName,
			name: user.name,
			email: user.email,
			avatar: user.avatar,
		};
		onSelect(userSummary);
	};

	return (
		<UserSearchCombobox
			onSelect={handleSelect}
			excludeUserIds={excludeUserIds}
			placeholder={placeholder}
			disabled={disabled}
			minChars={3}
			inputTrailing={<InfoTooltip />}
		/>
	);
}
