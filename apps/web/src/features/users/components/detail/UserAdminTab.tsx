import { Button } from "@/components";
import type { User } from "@/lib/api";
import { STATUS_COLORS } from "@/lib/status-colors";
import { cn } from "@/lib/utils";
import { Ban, UserCheck } from "lucide-react";
import { BookingLimitsSection } from "./BookingLimitsSection";

const SOURCE_LABELS: Record<NonNullable<User["directorySource"]>, string> = {
	access: "First sign-in",
	csv: "CSV import",
	manual: "Added by an admin",
	calendar: "Calendar guest",
};

interface UserAdminTabProps {
	user: User;
	canSuspend: boolean;
	canUnsuspend: boolean;
	onSuspend: () => void;
	onUnsuspend: () => void;
	onDelete: () => void;
	// Pending states
	isSuspending: boolean;
	isUnsuspending: boolean;
	isDeleting: boolean;
}

export function UserAdminTab({
	user,
	canSuspend,
	canUnsuspend,
	onSuspend,
	onUnsuspend,
	onDelete,
	isSuspending,
	isUnsuspending,
	isDeleting,
}: UserAdminTabProps) {
	const statusLabel = user.status
		? user.status.charAt(0).toUpperCase() + user.status.slice(1)
		: user.active
			? "Active"
			: "Inactive";

	const statusColor = (() => {
		switch (user.status) {
			case "active":
				return STATUS_COLORS.positive.text;
			case "suspended":
				return STATUS_COLORS.negative.text;
			default:
				return user.active ? STATUS_COLORS.positive.text : STATUS_COLORS.neutral.text;
		}
	})();

	return (
		<div className="p-4 space-y-4">
			{/* Account Info */}
			<div>
				<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
					Account Info
				</h3>
				<div className="space-y-2 text-sm">
					<div className="flex justify-between">
						<span className="text-muted-foreground">Status</span>
						<span className={cn("font-medium", statusColor)}>{statusLabel}</span>
					</div>
					{user.directorySource && (
						<div className="flex justify-between">
							<span className="text-muted-foreground">Added through</span>
							<span className="font-medium">{SOURCE_LABELS[user.directorySource]}</span>
						</div>
					)}
					{user.createdAt && (
						<div className="flex justify-between">
							<span className="text-muted-foreground">Created</span>
							<span>{new Date(user.createdAt).toLocaleDateString()}</span>
						</div>
					)}
					<div className="flex justify-between">
						<span className="text-muted-foreground">Last Login</span>
						<span>{user.lastLoginAt ? new Date(user.lastLoginAt).toLocaleString() : "Never"}</span>
					</div>
				</div>
			</div>

			{/* Per-user booking allowances */}
			<BookingLimitsSection user={user} />

			<div className="border-t border-border pt-4">
				<p className="text-sm text-muted-foreground mb-4">
					Administrative actions for managing this user account.
				</p>
			</div>

			{/* Suspend User */}
			{canSuspend && (
				<div className="space-y-1">
					<Button
						variant="outline"
						className="w-full text-orange-600 border-orange-300 hover:bg-orange-50"
						onClick={onSuspend}
						disabled={isSuspending}
					>
						<Ban className="w-4 h-4 mr-2" />
						Suspend User
					</Button>
					<p className="text-xs text-muted-foreground px-1">
						Block this user from the app until they are reactivated.
					</p>
				</div>
			)}

			{/* Reactivate User */}
			{canUnsuspend && (
				<div className="space-y-1">
					<Button
						variant="outline"
						className="w-full"
						onClick={onUnsuspend}
						disabled={isUnsuspending}
					>
						<UserCheck className="w-4 h-4 mr-2" />
						{isUnsuspending ? "Reactivating..." : "Reactivate User"}
					</Button>
					<p className="text-xs text-muted-foreground px-1">
						Restore access for this suspended user.
					</p>
				</div>
			)}

			{/* Delete User - at bottom with separator */}
			<div className="pt-4 border-t border-border space-y-1">
				<Button
					variant="danger-outline"
					className="w-full"
					onClick={onDelete}
					disabled={isDeleting}
				>
					{isDeleting ? "Deleting..." : "Delete User"}
				</Button>
				<p className="text-xs text-muted-foreground px-1">
					Permanently remove this user and all their data. This cannot be undone.
				</p>
			</div>
		</div>
	);
}
