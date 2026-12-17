import { Button, ConfirmModal, Spinner } from "@/components";
import { type GoogleCalendarSync, type ResourceCalendar, googleCalendarSyncApi } from "@/lib/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Copy, RefreshCw, Unlink } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

interface SpaceGoogleCalendarIntegrationProps {
	spaceId: string;
	placeId: string;
	spaceName: string;
	googleCalendarSync?: GoogleCalendarSync;
	onUpdate: () => void;
}

/**
 * Format a date string as a relative time (e.g., "2 minutes ago", "3 hours ago")
 */
function formatRelativeTime(dateStr: string): string {
	const date = new Date(dateStr);
	const now = new Date();
	const diffMs = now.getTime() - date.getTime();
	const diffSec = Math.floor(diffMs / 1000);
	const diffMin = Math.floor(diffSec / 60);
	const diffHour = Math.floor(diffMin / 60);
	const diffDay = Math.floor(diffHour / 24);

	if (diffSec < 60) return "just now";
	if (diffMin < 60) return `${diffMin} minute${diffMin === 1 ? "" : "s"} ago`;
	if (diffHour < 24) return `${diffHour} hour${diffHour === 1 ? "" : "s"} ago`;
	return `${diffDay} day${diffDay === 1 ? "" : "s"} ago`;
}

export function SpaceGoogleCalendarIntegration({
	spaceId,
	placeId,
	spaceName,
	googleCalendarSync,
	onUpdate,
}: SpaceGoogleCalendarIntegrationProps) {
	const queryClient = useQueryClient();
	const [selectedCalendarId, setSelectedCalendarId] = useState("");
	const [showUnlinkConfirm, setShowUnlinkConfirm] = useState(false);

	const isLinked = !!googleCalendarSync;

	// Fetch resource calendars (for dropdown when unlinked, for name lookup when linked)
	const { data: resourceCalendarData, isLoading: isLoadingCalendars } = useQuery({
		queryKey: ["google-calendar-sync", "resource-calendars"],
		queryFn: () => googleCalendarSyncApi.getResourceCalendars(),
		staleTime: 5 * 60 * 1000,
	});

	// Fetch sync status when linked
	const { data: syncStatus } = useQuery({
		queryKey: ["google-calendar-sync", "space-status", spaceId],
		queryFn: () => googleCalendarSyncApi.getCalendarStatus(spaceId),
		enabled: isLinked,
		refetchInterval: 30000, // Poll every 30s
	});

	const calendars = resourceCalendarData?.calendars ?? [];

	// Find the selected calendar object
	const selectedCalendar = useMemo(
		() => calendars.find((c) => c.calendarId === selectedCalendarId),
		[calendars, selectedCalendarId],
	);

	// Look up the linked calendar's human-readable name
	const linkedCalendarName = useMemo(() => {
		if (!isLinked || !googleCalendarSync?.calendarId) return null;
		const match = calendars.find((c) => c.calendarId === googleCalendarSync.calendarId);
		return match?.name ?? null;
	}, [isLinked, googleCalendarSync?.calendarId, calendars]);

	// Link calendar mutation
	const linkMutation = useMutation({
		mutationFn: () => {
			if (!selectedCalendar) throw new Error("No calendar selected");
			return googleCalendarSyncApi.linkCalendar(spaceId, {
				resourceId: selectedCalendar.resourceId,
				calendarId: selectedCalendar.calendarId,
			});
		},
		onSuccess: () => {
			toast.success("Calendar linked successfully");
			queryClient.invalidateQueries({
				queryKey: ["spaces", placeId],
			});
			queryClient.invalidateQueries({
				queryKey: ["google-calendar-sync"],
			});
			onUpdate();
		},
		onError: (error) => {
			toast.error(error instanceof Error ? error.message : "Failed to link calendar");
		},
	});

	// Unlink calendar mutation
	const unlinkMutation = useMutation({
		mutationFn: () => googleCalendarSyncApi.unlinkCalendar(spaceId),
		onSuccess: () => {
			toast.success("Calendar unlinked successfully");
			setShowUnlinkConfirm(false);
			queryClient.invalidateQueries({
				queryKey: ["spaces", placeId],
			});
			queryClient.invalidateQueries({
				queryKey: ["google-calendar-sync"],
			});
			onUpdate();
		},
		onError: (error) => {
			toast.error(error instanceof Error ? error.message : "Failed to unlink calendar");
		},
	});

	// Sync now mutation
	const syncMutation = useMutation({
		mutationFn: () => googleCalendarSyncApi.syncNow(spaceId),
		onSuccess: () => {
			toast.success("Sync triggered successfully");
			queryClient.invalidateQueries({
				queryKey: ["google-calendar-sync", "space-status", spaceId],
			});
			queryClient.invalidateQueries({
				queryKey: ["reservations"],
			});
		},
		onError: (error) => {
			toast.error(error instanceof Error ? error.message : "Sync failed");
		},
	});

	// Linked state
	if (isLinked) {
		const statusColor = syncStatus?.lastSyncError ? "text-red-600" : "text-green-600";
		const statusLabel = syncStatus?.lastSyncError ? "Error" : "Active";

		return (
			<div className="px-4 py-4 space-y-4">
				<div className="flex items-center justify-between">
					<h3 className="text-sm font-semibold text-foreground">Google Calendar</h3>
					<span className="inline-flex items-center gap-1.5 text-xs font-medium text-green-700 bg-green-50 border border-green-200 rounded-full px-2 py-0.5">
						<CheckCircle2 className="w-3 h-3" />
						Connected
					</span>
				</div>

				{/* Calendar info */}
				<div className="bg-muted/50 rounded-xl p-3 space-y-1.5">
					{linkedCalendarName && (
						<div className="text-sm font-medium text-foreground">{linkedCalendarName}</div>
					)}
					<div className="flex items-center gap-1.5">
						<span className="text-xs text-muted-foreground truncate min-w-0 flex-1">
							{googleCalendarSync.calendarId}
						</span>
						<button
							type="button"
							onClick={() => {
								navigator.clipboard.writeText(googleCalendarSync.calendarId);
								toast.success("Calendar email copied");
							}}
							className="flex-shrink-0 p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
							title="Copy calendar email"
						>
							<Copy className="w-3.5 h-3.5" />
						</button>
					</div>
				</div>

				{/* Sync status */}
				<div className="space-y-2">
					<div className="flex items-center justify-between text-sm">
						<span className="text-muted-foreground">Status</span>
						<span className={`font-medium ${statusColor}`}>{statusLabel}</span>
					</div>
					{syncStatus?.lastSyncAt && (
						<div className="flex items-center justify-between text-sm">
							<span className="text-muted-foreground">Last synced</span>
							<span className="text-foreground">{formatRelativeTime(syncStatus.lastSyncAt)}</span>
						</div>
					)}
					{syncStatus?.lastSyncError && (
						<div className="bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg px-3 py-2">
							<p className="text-xs text-red-700 dark:text-red-300">{syncStatus.lastSyncError}</p>
						</div>
					)}
				</div>

				{/* Actions */}
				<div className="space-y-2 pt-2">
					<Button
						variant="secondary"
						size="sm"
						className="w-full"
						onClick={() => syncMutation.mutate()}
						disabled={syncMutation.isPending}
					>
						<RefreshCw className={`w-4 h-4 mr-2 ${syncMutation.isPending ? "animate-spin" : ""}`} />
						{syncMutation.isPending ? "Syncing..." : "Sync Now"}
					</Button>

					<Button
						variant="secondary"
						size="sm"
						className="w-full text-red-600 hover:text-red-700"
						onClick={() => setShowUnlinkConfirm(true)}
					>
						<Unlink className="w-4 h-4 mr-2" />
						Unlink Calendar
					</Button>
				</div>

				<ConfirmModal
					isOpen={showUnlinkConfirm}
					onClose={() => setShowUnlinkConfirm(false)}
					onConfirm={() => unlinkMutation.mutate()}
					title="Unlink Calendar"
					message={`Are you sure you want to unlink "${spaceName}" from Google Calendar? Existing synced reservations will be kept, but new events will no longer sync.`}
					confirmLabel="Unlink"
					cancelLabel="Cancel"
					variant="warning"
					isLoading={unlinkMutation.isPending}
				/>
			</div>
		);
	}

	// Not linked state
	return (
		<div className="px-4 py-4 space-y-4">
			<h3 className="text-sm font-semibold text-foreground">Google Calendar</h3>

			<p className="text-sm text-muted-foreground">
				Link this meeting room to a Google Calendar resource calendar to enable two-way sync. Events
				created here or in Google Calendar are synced within a few minutes.
			</p>

			{/* Resource calendar dropdown */}
			<div className="space-y-1.5">
				<label
					htmlFor="resource-calendar-select"
					className="text-xs font-medium text-muted-foreground"
				>
					Resource Calendar
				</label>
				{isLoadingCalendars ? (
					<div className="flex items-center gap-2 py-2">
						<Spinner size="sm" />
						<span className="text-sm text-muted-foreground">Loading calendars...</span>
					</div>
				) : (
					<select
						id="resource-calendar-select"
						value={selectedCalendarId}
						onChange={(e) => setSelectedCalendarId(e.target.value)}
						className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm text-foreground focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all"
					>
						<option value="">Select a calendar...</option>
						{calendars.map((cal: ResourceCalendar) => {
							const isLinkedElsewhere = cal.linkedSpaceId && cal.linkedSpaceId !== spaceId;
							return (
								<option key={cal.calendarId} value={cal.calendarId} disabled={!!isLinkedElsewhere}>
									{cal.name}
									{cal.capacity ? ` (${cal.capacity} people)` : ""}
									{isLinkedElsewhere
										? ` — linked to ${cal.linkedSpaceName || "another space"}`
										: ""}
								</option>
							);
						})}
					</select>
				)}
			</div>

			{/* Warning banner */}
			{selectedCalendarId && (
				<div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg px-3 py-2">
					<div className="flex items-start gap-2">
						<AlertTriangle className="h-4 w-4 text-amber-600 mt-0.5 flex-shrink-0" />
						<div className="text-sm text-amber-800 dark:text-amber-200">
							<p className="font-medium">Booking policy bypass</p>
							<p>
								Events created directly in Google Calendar skip the booking policies (duration
								limits, quotas, working hours). They are accepted unless the room is already booked.
							</p>
						</div>
					</div>
				</div>
			)}

			{/* Link button */}
			<Button
				variant="pop"
				size="sm"
				className="w-full"
				onClick={() => linkMutation.mutate()}
				disabled={!selectedCalendarId || linkMutation.isPending || isLoadingCalendars}
				isLoading={linkMutation.isPending}
			>
				Link Calendar
			</Button>
		</div>
	);
}
