import { Button, ConfirmModal, DetailPanel } from "@/components";
import type { ReservationCardData } from "@/components/reservations";
import { adminReservationsApi } from "@/lib/api";
import { invalidateReservationQueries } from "@/lib/query-keys";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { CalendarDays } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

interface MultiSelectDetailPanelProps {
	selectedIds: Set<string>;
	totalCount: number;
	reservations: ReservationCardData[];
	onSelectAll: () => void;
	onClearSelection: () => void;
}

/**
 * Detail panel for managing multiple selected reservations.
 * Only action: bulk cancel. All other operations are per-reservation.
 */
export function MultiSelectDetailPanel({
	selectedIds,
	totalCount,
	reservations,
	onSelectAll,
	onClearSelection,
}: MultiSelectDetailPanelProps) {
	const queryClient = useQueryClient();
	const [showCancelConfirm, setShowCancelConfirm] = useState(false);

	// Get selected reservations data
	const selectedReservations = useMemo(() => {
		return reservations.filter((r) => selectedIds.has(r._id));
	}, [reservations, selectedIds]);

	// Count cancellable reservations
	const cancellableCount = useMemo(() => {
		return selectedReservations.filter((r) => r.status !== "cancelled").length;
	}, [selectedReservations]);

	// Calculate status breakdown
	const statusBreakdown = useMemo(() => {
		const breakdown: Record<string, number> = {
			confirmed: 0,
			tentative: 0,
			cancelled: 0,
		};
		for (const reservation of selectedReservations) {
			breakdown[reservation.status] = (breakdown[reservation.status] || 0) + 1;
		}
		return breakdown;
	}, [selectedReservations]);

	// Bulk cancel mutation
	const bulkCancelMutation = useMutation({
		mutationFn: (ids: string[]) => adminReservationsApi.bulkCancel(ids),
		onSuccess: (data) => {
			void invalidateReservationQueries(queryClient);
			toast.success(`Cancelled ${data.cancelled} reservations`);
			setShowCancelConfirm(false);
			onClearSelection();
		},
		onError: () => {
			toast.error("Failed to cancel reservations");
		},
	});

	const handleBulkCancel = () => {
		const allIds = selectedReservations.filter((r) => r.status !== "cancelled").map((r) => r._id);
		if (allIds.length === 0) {
			toast.error("No active reservations selected to cancel");
			return;
		}
		if (allIds.length > 5) {
			setShowCancelConfirm(true);
		} else {
			bulkCancelMutation.mutate(allIds);
		}
	};

	const handleConfirmCancel = () => {
		const allIds = selectedReservations.filter((r) => r.status !== "cancelled").map((r) => r._id);
		bulkCancelMutation.mutate(allIds);
	};

	const isAllSelected = totalCount > 0 && selectedIds.size === totalCount;

	const titleIcon = <CalendarDays className="w-4 h-4 text-muted-foreground" />;

	return (
		<DetailPanel
			title={`${selectedIds.size} Reservations Selected`}
			titleIcon={titleIcon}
			onClose={onClearSelection}
		>
			<div className="space-y-6">
				{/* Selection info */}
				<div className="bg-muted/50 rounded-lg p-3">
					<div className="flex items-center justify-between">
						<span className="text-sm text-muted-foreground">
							{selectedIds.size} of {totalCount} reservations selected
						</span>
						{!isAllSelected && (
							<button
								type="button"
								onClick={onSelectAll}
								className="text-xs text-primary-600 hover:text-primary-700 hover:underline"
							>
								Select all {totalCount}
							</button>
						)}
					</div>
				</div>

				{/* Cancel Reservations */}
				{cancellableCount > 0 && (
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Cancel Reservations
						</h3>
						<button
							type="button"
							onClick={handleBulkCancel}
							disabled={bulkCancelMutation.isPending}
							className="w-full px-3 py-2 text-sm font-medium rounded-lg transition-colors bg-red-50 text-red-700 hover:bg-red-100 border border-red-200 disabled:opacity-50 disabled:cursor-not-allowed"
						>
							Cancel {cancellableCount} Reservation
							{cancellableCount !== 1 ? "s" : ""}
						</button>
					</div>
				)}

				{/* Selection Summary */}
				{(statusBreakdown.confirmed > 0 ||
					statusBreakdown.tentative > 0 ||
					statusBreakdown.cancelled > 0) && (
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Selection Summary
						</h3>
						<div className="space-y-1 text-sm">
							{statusBreakdown.confirmed > 0 && (
								<div className="flex items-center gap-2">
									<div className="w-2 h-2 rounded-full bg-green-500" />
									<span className="text-muted-foreground">
										{statusBreakdown.confirmed} confirmed
									</span>
								</div>
							)}
							{statusBreakdown.tentative > 0 && (
								<div className="flex items-center gap-2">
									<div className="w-2 h-2 rounded-full bg-orange-500" />
									<span className="text-muted-foreground">
										{statusBreakdown.tentative} tentative
									</span>
								</div>
							)}
							{statusBreakdown.cancelled > 0 && (
								<div className="flex items-center gap-2">
									<div className="w-2 h-2 rounded-full bg-red-500" />
									<span className="text-muted-foreground">
										{statusBreakdown.cancelled} cancelled
									</span>
								</div>
							)}
						</div>
					</div>
				)}

				{/* Clear Selection */}
				<Button variant="outline" className="w-full" onClick={onClearSelection}>
					Clear Selection
				</Button>
			</div>

			{/* Cancel Confirmation Modal */}
			<ConfirmModal
				isOpen={showCancelConfirm}
				onClose={() => setShowCancelConfirm(false)}
				onConfirm={handleConfirmCancel}
				title="Cancel Reservations"
				message={`Are you sure you want to cancel ${cancellableCount} reservations? This cannot be undone.`}
				confirmLabel="Cancel Reservations"
				variant="warning"
				isLoading={bulkCancelMutation.isPending}
			/>
		</DetailPanel>
	);
}
