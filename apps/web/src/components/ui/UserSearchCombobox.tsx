import { useClickOutside, useDebounce } from "@/hooks";
import { type User, usersApi } from "@/lib/api";
import { getUserDisplayName } from "@/lib/user-utils";
import { cn, getInitialsAvatarUrl } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useMemo, useRef, useState } from "react";

/**
 * Minimal user shape returned by search - consumers can use this
 * without depending on the full User type from the API layer.
 */
export interface SearchUser {
	_id: string;
	firstName?: string;
	lastName?: string;
	name?: string;
	email: string;
	avatar?: { type: "generated" | "custom" | "preset"; url?: string; presetId?: string };
	profilePicture?: string;
}

export interface UserSearchComboboxProps {
	/** Called when a user is selected from the dropdown */
	onSelect: (user: SearchUser) => void;
	/** Placeholder text for the search input */
	placeholder?: string;
	/** Minimum characters before search triggers (default: 2). Ignored in browseFirst mode. */
	minChars?: number;
	/**
	 * Browse-first mode: load the full org roster (shared `["users"]` query)
	 * and open the dropdown on focus — no minimum characters. Typing filters
	 * the roster client-side by name/email. `minChars`/`debounceMs` are
	 * ignored. Suited to org sizes where the full list is cheap (<~200).
	 */
	browseFirst?: boolean;
	/** User IDs to exclude from results */
	excludeUserIds?: string[];
	/** Optional render function for a custom selected-user display above/below the input */
	renderSelected?: () => React.ReactNode;
	/** Additional class name for the outer container */
	className?: string;
	/** Whether the input is disabled */
	disabled?: boolean;
	/** Whether to show the input (set false to hide when a user is selected) */
	showInput?: boolean;
	/** Debounce delay in ms (default: 300). Ignored in browseFirst mode. */
	debounceMs?: number;
	/** Dropdown max-height class (default: "max-h-60") */
	dropdownMaxHeight?: string;
	/** Optional trailing element inside the input wrapper (e.g. info tooltip) */
	inputTrailing?: React.ReactNode;
	/** Custom input className override */
	inputClassName?: string;
	/** Custom dropdown item className override */
	dropdownItemClassName?: string;
}

/**
 * Base user-search combobox with dropdown.
 *
 * Handles: search input, debounce, API call, dropdown rendering, click-outside.
 * Consumers wrap this to add single-select, multi-select, or other behaviour.
 * Two modes: server search (default, min-char gated) and browse-first
 * (roster preloaded, opens on focus, client-side filter).
 */
export function UserSearchCombobox({
	onSelect,
	placeholder = "Search users...",
	minChars = 2,
	browseFirst = false,
	excludeUserIds = [],
	renderSelected,
	className,
	disabled = false,
	showInput = true,
	debounceMs = 300,
	dropdownMaxHeight = "max-h-60",
	inputTrailing,
	inputClassName,
	dropdownItemClassName,
}: UserSearchComboboxProps) {
	const [query, setQuery] = useState("");
	const [isOpen, setIsOpen] = useState(false);
	const containerRef = useRef<HTMLDivElement>(null);
	const inputRef = useRef<HTMLInputElement>(null);

	const debouncedQuery = useDebounce(query, debounceMs);

	// Server search — default mode only, when the query meets minimum length
	const { data: users = [], isLoading } = useQuery({
		queryKey: ["users", "search", debouncedQuery],
		queryFn: () => usersApi.search(debouncedQuery),
		enabled: !browseFirst && debouncedQuery.length >= minChars,
		staleTime: 30_000,
	});

	// Browse-first roster — shares the app-wide ["users"] cache, so it's
	// usually warm before the dropdown ever opens
	const { data: roster = [], isLoading: isRosterLoading } = useQuery({
		queryKey: ["users"],
		queryFn: usersApi.list,
		enabled: browseFirst,
		staleTime: 30_000,
	});

	const filteredUsers = useMemo(() => {
		const excludeSet = new Set(excludeUserIds);
		if (!browseFirst) {
			return users.filter((u: User) => !excludeSet.has(u._id));
		}
		// Client-side filter on the RAW query — no debounce needed for a local list
		const q = query.trim().toLowerCase();
		const matches = roster.filter((u: User) => {
			if (excludeSet.has(u._id)) return false;
			if (q.length === 0) return true;
			return getUserDisplayName(u).toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
		});
		return [...matches].sort((a, b) =>
			getUserDisplayName(a).localeCompare(getUserDisplayName(b), undefined, {
				sensitivity: "base",
			}),
		);
	}, [browseFirst, users, roster, query, excludeUserIds]);

	// Close dropdown when clicking outside
	useClickOutside(
		containerRef,
		useCallback(() => setIsOpen(false), []),
	);

	const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
		const value = e.target.value;
		setQuery(value);
		setIsOpen(browseFirst ? true : value.length >= minChars);
	};

	const handleSelect = (user: User) => {
		const searchUser: SearchUser = {
			_id: user._id,
			firstName: user.firstName,
			lastName: user.lastName,
			name: user.name,
			email: user.email,
			avatar: user.avatar,
		};
		onSelect(searchUser);
		setQuery("");
		setIsOpen(false);
	};

	const showLoading = browseFirst ? isRosterLoading : isLoading;
	const showEmpty = browseFirst
		? !isRosterLoading && filteredUsers.length === 0
		: !isLoading && filteredUsers.length === 0 && debouncedQuery.length >= minChars;

	return (
		<div ref={containerRef} className={cn("relative", className)}>
			{/* Optional custom selected-user display */}
			{renderSelected?.()}

			{showInput && (
				<div className="relative">
					<input
						ref={inputRef}
						type="text"
						value={query}
						onChange={handleInputChange}
						onFocus={() => {
							if (browseFirst || query.length >= minChars) setIsOpen(true);
						}}
						placeholder={placeholder}
						disabled={disabled}
						className={
							inputClassName ??
							cn(
								"block w-full px-4 py-2.5 border rounded-xl text-sm transition-colors bg-input text-foreground",
								"placeholder:text-muted-foreground",
								"focus:outline-none focus:ring-2 focus:ring-ring/20 focus:border-ring",
								"disabled:bg-muted disabled:text-muted-foreground",
								"border-border hover:border-muted-foreground/30",
								inputTrailing && "pr-10",
							)
						}
					/>
					{inputTrailing && (
						<div className="absolute right-3 top-1/2 -translate-y-1/2">{inputTrailing}</div>
					)}
				</div>
			)}

			{isOpen && (
				<div
					className={cn(
						"absolute top-full left-0 right-0 mt-1 bg-popover border border-border rounded-xl shadow-lg z-50 overflow-auto",
						dropdownMaxHeight,
					)}
				>
					{showLoading && (
						<div className="p-3 text-sm text-muted-foreground">
							{browseFirst ? "Loading people..." : "Searching..."}
						</div>
					)}
					{showEmpty && (
						<div className="p-3 text-sm text-muted-foreground">
							{browseFirst ? "No matching people" : "No users found"}
						</div>
					)}
					{filteredUsers.map((user: User) => (
						<button
							key={user._id}
							type="button"
							className={
								dropdownItemClassName ??
								"flex items-center gap-2 w-full px-3 py-2 text-left hover:bg-muted transition-colors first:rounded-t-xl last:rounded-b-xl"
							}
							onClick={() => handleSelect(user)}
						>
							<img
								src={user.avatar?.url ?? getInitialsAvatarUrl(getUserDisplayName(user), user.email)}
								crossOrigin="anonymous"
								alt=""
								className="w-6 h-6 rounded-full object-cover shrink-0"
							/>
							<div className="flex-1 min-w-0">
								<div className="text-sm font-medium truncate">{getUserDisplayName(user)}</div>
								<div className="text-xs text-muted-foreground truncate">{user.email}</div>
							</div>
						</button>
					))}
				</div>
			)}
		</div>
	);
}
