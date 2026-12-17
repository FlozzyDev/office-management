import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	Spinner,
} from "@/components";
import type { ReservationCardData } from "@/components/reservations";
import { AlertTriangle, ChevronDown, Pencil, User } from "lucide-react";
import type { useReservationDetail } from "../../hooks/useReservationDetail";

type HookReturn = ReturnType<typeof useReservationDetail>;

interface ReservationAdminTabProps {
	reservation: ReservationCardData;
	getStatusColor: () => string;
	canCheckIn: boolean;
	canCheckOut: boolean;
	showReassignSection: boolean;
	setShowReassignSection: (v: boolean) => void;
	setSelectedUserId: (v: string) => void;
	validationWarnings: HookReturn["validationWarnings"];
	setValidationWarnings: HookReturn["setValidationWarnings"];
	showOverrideConfirm: boolean;
	setShowOverrideConfirm: (v: boolean) => void;
	filterOptionsQuery: HookReturn["filterOptionsQuery"];
	cancelMutation: HookReturn["cancelMutation"];
	reassignMutation: HookReturn["reassignMutation"];
	handleSelectUserForReassign: (userId: string) => void;
	getSelectedUserName: () => string;
	handleCancelClick: () => void;
	setShowCheckInConfirm: (v: boolean) => void;
	setShowCheckOutConfirm: (v: boolean) => void;
	onEdit?: (reservation: ReservationCardData) => void;
}

export function ReservationAdminTab({
	reservation,
	getStatusColor,
	canCheckIn,
	canCheckOut,
	showReassignSection,
	setShowReassignSection,
	setSelectedUserId,
	validationWarnings,
	setValidationWarnings,
	showOverrideConfirm,
	setShowOverrideConfirm,
	filterOptionsQuery,
	cancelMutation,
	reassignMutation,
	handleSelectUserForReassign,
	getSelectedUserName,
	handleCancelClick,
	setShowCheckInConfirm,
	setShowCheckOutConfirm,
	onEdit,
}: ReservationAdminTabProps) {
	const filterOptions = filterOptionsQuery.data;

	return (
		<div className="p-4 space-y-4">
			{/* Account Info */}
			<div>
				<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
					Reservation Info
				</h3>
				<div className="space-y-2 text-sm">
					<div className="flex justify-between">
						<span className="text-muted-foreground">Status</span>
						<span className={`px-2 py-0.5 text-xs font-medium rounded-full ${getStatusColor()}`}>
							{reservation.status.charAt(0).toUpperCase() + reservation.status.slice(1)}
						</span>
					</div>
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
				</div>
			</div>

			{/* Admin Action Buttons */}
			<div className="pt-4 border-t border-border space-y-2">
				{/* Edit Button */}
				{reservation.status === "confirmed" && onEdit && (
					<Button variant="outline" className="w-full" onClick={() => onEdit(reservation)}>
						<Pencil className="w-4 h-4 mr-2" aria-hidden="true" />
						Edit
					</Button>
				)}

				{/* Check In (admin confirmation) */}
				{canCheckIn && (
					<Button variant="primary" className="w-full" onClick={() => setShowCheckInConfirm(true)}>
						Check In
					</Button>
				)}

				{/* Check Out (admin confirmation) */}
				{canCheckOut && (
					<Button variant="outline" className="w-full" onClick={() => setShowCheckOutConfirm(true)}>
						Check Out
					</Button>
				)}

				{/* Reassign User Section — only for single-capacity spaces (desks) */}
				{reservation.status !== "cancelled" &&
					reservation.space?.capacity === 1 &&
					(!showReassignSection ? (
						<Button
							variant="outline"
							className="w-full"
							onClick={() => setShowReassignSection(true)}
						>
							<User className="w-4 h-4 mr-2" />
							Reassign User
						</Button>
					) : (
						<div className="space-y-2">
							<div className="flex items-center justify-between">
								<span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
									Reassign to
								</span>
								<button
									type="button"
									onClick={() => {
										setShowReassignSection(false);
										setSelectedUserId("");
										setValidationWarnings([]);
									}}
									className="text-xs text-muted-foreground hover:text-foreground"
								>
									Cancel
								</button>
							</div>
							<DropdownMenu>
								<DropdownMenuTrigger asChild>
									<Button
										variant="outline"
										className="w-full justify-between"
										disabled={reassignMutation.isPending}
									>
										<span className="flex items-center gap-2 truncate">
											<User className="w-4 h-4 flex-shrink-0" />
											<span className="truncate">{getSelectedUserName()}</span>
										</span>
										{reassignMutation.isPending ? (
											<Spinner size="sm" />
										) : (
											<ChevronDown className="w-4 h-4 flex-shrink-0" />
										)}
									</Button>
								</DropdownMenuTrigger>
								<DropdownMenuContent
									align="start"
									className="w-[var(--radix-dropdown-menu-trigger-width)] max-h-60 overflow-y-auto"
								>
									{filterOptions?.users?.map((user) => (
										<DropdownMenuItem
											key={user._id}
											disabled={user._id === reservation.organizer.user_id}
											onSelect={() => handleSelectUserForReassign(user._id)}
										>
											<div className="flex flex-col">
												<span
													className={
														user._id === reservation.organizer.user_id
															? "text-muted-foreground"
															: ""
													}
												>
													{user.name}
													{user._id === reservation.organizer.user_id && " (current)"}
												</span>
												<span className="text-xs text-muted-foreground">{user.email}</span>
											</div>
										</DropdownMenuItem>
									))}
								</DropdownMenuContent>
							</DropdownMenu>

							{/* Show validation warnings inline */}
							{validationWarnings.length > 0 && !showOverrideConfirm && (
								<div className="bg-orange-50 border border-orange-200 rounded-lg p-3">
									<div className="flex items-start gap-2">
										<AlertTriangle className="w-4 h-4 text-orange-600 mt-0.5 flex-shrink-0" />
										<div className="space-y-1">
											<p className="text-sm font-medium text-orange-700">Validation warnings</p>
											<ul className="text-xs text-orange-700 space-y-1">
												{validationWarnings.map((w) => (
													<li key={w.code}>{w.message}</li>
												))}
											</ul>
											<Button
												variant="outline"
												size="sm"
												className="mt-2 bg-card border-orange-300 text-orange-700 hover:bg-orange-50"
												onClick={() => setShowOverrideConfirm(true)}
											>
												Override &amp; Reassign Anyway
											</Button>
										</div>
									</div>
								</div>
							)}
						</div>
					))}

				{reservation.status !== "cancelled" && (
					<Button
						variant="danger-outline"
						className="w-full"
						onClick={handleCancelClick}
						disabled={cancelMutation.isPending}
					>
						{cancelMutation.isPending ? (
							<>
								<Spinner size="sm" className="mr-2" />
								Cancelling...
							</>
						) : (
							"Cancel Reservation"
						)}
					</Button>
				)}
			</div>
		</div>
	);
}
