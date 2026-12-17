import { useState } from "react";
import { X, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ConfirmModal } from "@/components/modals";
import { UserAvatar } from "@/features/users/components/shared/UserAvatar";
import type { UserAvatar as UserAvatarType } from "@/lib/api";

interface SpaceOwnerCardProps {
	user: {
		_id: string;
		firstName?: string;
		lastName?: string;
		name?: string;
		email: string;
		avatar?: UserAvatarType;
		profilePicture?: string;
	};
	onRemove?: () => void;
	isRemoving?: boolean;
}

/**
 * Displays the current space owner with optional remove action.
 * Shows confirmation modal before removing.
 */
export function SpaceOwnerCard({ user, onRemove, isRemoving = false }: SpaceOwnerCardProps) {
	const [showConfirm, setShowConfirm] = useState(false);

	const displayName =
		user.name ?? (`${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email);

	const handleConfirmRemove = () => {
		setShowConfirm(false);
		onRemove?.();
	};

	return (
		<>
			<div
				className={cn(
					"group flex items-center gap-3 p-3 rounded-xl border border-border bg-card transition-colors",
					isRemoving && "opacity-50",
				)}
			>
				<UserAvatar
					name={displayName}
					email={user.email}
					avatar={user.avatar}
					imageUrl={user.profilePicture}
					size="md"
				/>

				<div className="flex-1 min-w-0">
					<div className="text-sm font-medium truncate">{displayName}</div>
					<div className="text-xs text-muted-foreground truncate">{user.email}</div>
				</div>

				{onRemove && (
					<button
						type="button"
						onClick={() => setShowConfirm(true)}
						disabled={isRemoving}
						className={cn(
							"p-1.5 rounded-lg text-muted-foreground hover:text-red-600 hover:bg-red-100",
							"opacity-0 group-hover:opacity-100 transition-opacity",
							isRemoving && "opacity-100",
						)}
						title="Remove Space Owner"
					>
						{isRemoving ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
					</button>
				)}
			</div>

			<ConfirmModal
				isOpen={showConfirm}
				onClose={() => setShowConfirm(false)}
				onConfirm={handleConfirmRemove}
				title="Remove Space Owner"
				message={`Are you sure you want to remove ${displayName} as the space owner? The space will become available for hot-desking.`}
				confirmLabel="Remove Space Owner"
				cancelLabel="Cancel"
				variant="danger"
			/>
		</>
	);
}
