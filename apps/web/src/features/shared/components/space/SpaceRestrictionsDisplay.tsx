import { useQuery } from "@tanstack/react-query";
import { usersApi } from "@/lib/api";
import { UserAvatar } from "@/features/users/components/shared/UserAvatar";
import type { Space } from "@/lib/api";
import { STATUS_COLORS } from "@/lib/status-colors";

interface SpaceRestrictionsDisplayProps {
	/** Space with owner info */
	space: Space;
	/** Current reservable status (may differ from space.is_reservable during editing) */
	isReservable: boolean;
	/** Display mode */
	mode: "view" | "edit";
	/** Callback for reservable toggle (edit mode only) */
	onReservableChange?: (value: boolean) => void;
}

/**
 * SpaceRestrictionsDisplay - Shows reservable status and owner info
 * In edit mode, reservable is a clickable toggle
 */
export function SpaceRestrictionsDisplay({
	space,
	isReservable,
	mode,
	onReservableChange,
}: SpaceRestrictionsDisplayProps) {
	const isEditable = mode === "edit";

	// Fetch current owner user data if exists
	const spaceOwnerId = space.space_owner?.user_id;
	const { data: ownerUser } = useQuery({
		queryKey: ["users", spaceOwnerId],
		queryFn: () => usersApi.getById(spaceOwnerId as string),
		enabled: !!spaceOwnerId,
	});

	const reservableBadgeClasses = isReservable
		? STATUS_COLORS.positive.badge
		: STATUS_COLORS.negative.badge;

	const editableHoverClasses = isEditable
		? isReservable
			? "hover:bg-pop-200 cursor-pointer"
			: "hover:bg-red-200 cursor-pointer"
		: "";

	return (
		<div>
			<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
				Restrictions
			</h3>

			<div className="space-y-3">
				{/* Reservable status */}
				<div className="flex items-center justify-between">
					<span className="text-sm text-muted-foreground">Reservable</span>
					{isEditable ? (
						<button
							type="button"
							onClick={() => onReservableChange?.(!isReservable)}
							className={`text-xs px-2 py-0.5 rounded-full transition-colors ${reservableBadgeClasses} ${editableHoverClasses}`}
						>
							{isReservable ? "Yes" : "No"}
						</button>
					) : (
						<span className={`text-xs px-2 py-0.5 rounded-full ${reservableBadgeClasses}`}>
							{isReservable ? "Yes" : "No"}
						</span>
					)}
				</div>

				{/* Current owner */}
				{space.space_owner && ownerUser && (
					<div className="p-3 rounded-xl border border-border bg-card">
						<div className="flex items-center gap-3">
							<UserAvatar
								name={ownerUser.name ?? ownerUser.email}
								email={ownerUser.email}
								avatar={ownerUser.avatar}
								size="sm"
							/>
							<div className="flex-1 min-w-0">
								<div className="text-sm font-medium truncate">
									{ownerUser.name ?? ownerUser.email}
								</div>
								{ownerUser.name && (
									<div className="text-xs text-muted-foreground truncate">{ownerUser.email}</div>
								)}
							</div>
						</div>
						<div className="mt-2 text-xs text-muted-foreground">
							{space.space_owner.restriction_disabled
								? "Space is released for booking"
								: "Restricted to this owner"}
						</div>
					</div>
				)}

				{/* No restrictions message */}
				{!space.space_owner && isReservable && (
					<p className="text-xs text-muted-foreground">
						No restrictions. Space is open for booking.
					</p>
				)}

				{/* Not reservable message */}
				{!isReservable && (
					<p className="text-xs text-muted-foreground">
						This space is not available for reservation.
					</p>
				)}
			</div>
		</div>
	);
}
