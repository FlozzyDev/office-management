import { Button } from "@/components";
import { useSetupStatus } from "@/hooks/useSetupStatus";
import { profileApi, settingsApi } from "@/lib/api";
import type {
	NotificationChannel,
	NotificationEventType,
	ReminderMinutes,
	UserNotificationPreferences,
} from "@/lib/api";
import { NOTIFICATION_EVENTS } from "@/lib/notification-constants";
import { cn } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

/**
 * Base notification channels (always available)
 */
const BASE_CHANNELS: Array<{
	value: NotificationChannel;
	label: string;
}> = [
	{ value: "email", label: "Email" },
	{ value: "in_app", label: "In-App" },
];

/**
 * Reminder time options
 */
const REMINDER_OPTIONS: Array<{ value: ReminderMinutes; label: string }> = [
	{ value: "5", label: "5 minutes before" },
	{ value: "10", label: "10 minutes before" },
	{ value: "15", label: "15 minutes before" },
	{ value: "30", label: "30 minutes before" },
	{ value: "60", label: "1 hour before" },
];

export function NotificationPreferencesSection() {
	const queryClient = useQueryClient();

	const { data: setupStatus } = useSetupStatus();

	// Fetch org notification config to determine allowed channels per event
	const { data: orgConfigData } = useQuery({
		queryKey: ["org-notification-config"],
		queryFn: settingsApi.getNotificationConfig,
	});

	// All channels that could be shown (Slack only if connected)
	const allChannels = setupStatus?.slack
		? [...BASE_CHANNELS, { value: "slack" as NotificationChannel, label: "Slack" }]
		: BASE_CHANNELS;

	// Get extra channels (beyond base) allowed by org config for a specific event type.
	// Base channels (Email, In-App) are always shown. Org config controls extras like Slack.
	const getEventChannelOptions = (eventType: NotificationEventType) => {
		const rule = orgConfigData?.config?.eventRules?.find((r) => r.eventType === eventType);
		const orgChannels = rule?.channels ?? [];
		const hasSlack = orgChannels.includes("slack");

		// Always show base channels; show Slack only if org has enabled it for this event
		return hasSlack ? allChannels : BASE_CHANNELS;
	};

	// Fetch current preferences
	const { data: prefsData, isLoading } = useQuery({
		queryKey: ["notification-preferences"],
		queryFn: profileApi.getNotificationPreferences,
	});

	const rawPrefs = prefsData?.preferences;
	const preferences: UserNotificationPreferences = {
		eventPreferences: rawPrefs?.eventPreferences ?? [],
		globalOptOut: rawPrefs?.globalOptOut ?? false,
		reminderMinutes: rawPrefs?.reminderMinutes,
	};

	// Update single event preference mutation
	const updateEventMutation = useMutation({
		mutationFn: ({
			eventType,
			enabled,
			channels,
		}: {
			eventType: string;
			enabled: boolean;
			channels?: string[];
		}) => profileApi.updateEventPreference(eventType, { enabled, channels }),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["notification-preferences"] });
		},
		onError: () => {
			toast.error("Failed to update notification preference");
		},
	});

	// Toggle global opt-out mutation
	const toggleOptOutMutation = useMutation({
		mutationFn: (optOut: boolean) => profileApi.toggleGlobalOptOut(optOut),
		onSuccess: (_, optOut) => {
			queryClient.invalidateQueries({ queryKey: ["notification-preferences"] });
			toast.success(optOut ? "All notifications disabled" : "Notifications enabled");
		},
		onError: () => {
			toast.error("Failed to update notification settings");
		},
	});

	// Update reminder minutes mutation
	const updateReminderMutation = useMutation({
		mutationFn: (reminderMinutes: ReminderMinutes) =>
			profileApi.updateNotificationPreferences({ reminderMinutes }),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["notification-preferences"] });
			toast.success("Reminder timing updated");
		},
		onError: () => {
			toast.error("Failed to update reminder timing");
		},
	});

	// Helper to check if an event is enabled
	const isEventEnabled = (eventType: NotificationEventType): boolean => {
		if (preferences.globalOptOut) return false;
		const eventPref = preferences.eventPreferences.find((p) => p.eventType === eventType);
		// Default to enabled if no preference set
		return eventPref?.enabled ?? true;
	};

	// Helper to get channels for an event (defaults to org-allowed channels)
	const getEventChannels = (eventType: NotificationEventType): string[] => {
		const eventPref = preferences.eventPreferences.find((p) => p.eventType === eventType);
		if (eventPref?.channels && eventPref.channels.length > 0) {
			return eventPref.channels;
		}
		// No user preference — default to org-allowed channels
		const orgRule = orgConfigData?.config?.eventRules?.find((r) => r.eventType === eventType);
		const orgChannels = orgRule?.channels ?? [];
		return orgChannels.length > 0
			? [...new Set(["email", "in_app", ...orgChannels])]
			: ["email", "in_app"];
	};

	// Handle event toggle
	const handleEventToggle = (eventType: NotificationEventType) => {
		if (preferences.globalOptOut) return;
		const currentEnabled = isEventEnabled(eventType);
		updateEventMutation.mutate({ eventType, enabled: !currentEnabled });
	};

	// Handle channel toggle for a specific event
	const handleChannelToggle = (eventType: NotificationEventType, channel: string) => {
		if (preferences.globalOptOut) return;
		const currentChannels = getEventChannels(eventType);
		const hasChannel = currentChannels.includes(channel);

		let newChannels: string[];
		if (hasChannel) {
			// Don't allow removing all channels - keep at least one
			newChannels = currentChannels.filter((c) => c !== channel);
			if (newChannels.length === 0) return;
		} else {
			newChannels = [...currentChannels, channel];
		}

		updateEventMutation.mutate({
			eventType,
			enabled: true,
			channels: newChannels,
		});
	};

	// Handle global opt-out toggle
	const handleGlobalOptOutToggle = () => {
		toggleOptOutMutation.mutate(!preferences.globalOptOut);
	};

	// Handle reminder minutes change
	const handleReminderChange = (minutes: ReminderMinutes) => {
		updateReminderMutation.mutate(minutes);
	};

	const isUpdating =
		updateEventMutation.isPending ||
		toggleOptOutMutation.isPending ||
		updateReminderMutation.isPending;

	if (isLoading) {
		return (
			<div className="bg-card border border-border rounded-xl p-6">
				<div className="animate-pulse">
					<div className="h-4 w-40 bg-muted rounded mb-4" />
					<div className="space-y-3">
						{[1, 2, 3, 4].map((i) => (
							<div key={i} className="h-12 bg-muted rounded" />
						))}
					</div>
				</div>
			</div>
		);
	}

	return (
		<div className="bg-card border border-border rounded-xl p-6">
			<div className="flex items-center gap-2 mb-4">
				<svg
					className="w-5 h-5 text-primary"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					aria-hidden="true"
				>
					<path
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth={2}
						d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
					/>
				</svg>
				<div>
					<h3 className="text-sm font-semibold text-foreground">Notifications</h3>
					<p className="text-xs text-muted-foreground mt-0.5">
						Choose which notifications you want to receive
					</p>
				</div>
			</div>

			<div className="space-y-4">
				{/* Global Opt-Out Toggle */}
				<div
					className={cn(
						"flex items-center justify-between p-4 rounded-xl border-2 transition-all",
						preferences.globalOptOut ? "border-red-200 bg-red-50" : "border-border bg-muted/30",
					)}
				>
					<div className="flex items-center gap-3">
						<div
							className={cn(
								"w-8 h-8 rounded-full flex items-center justify-center",
								preferences.globalOptOut ? "bg-red-100" : "bg-green-100",
							)}
						>
							{preferences.globalOptOut ? (
								<svg
									className="w-4 h-4 text-red-600"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
									aria-hidden="true"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
									/>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
									/>
								</svg>
							) : (
								<svg
									className="w-4 h-4 text-green-600"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
									aria-hidden="true"
								>
									<path
										strokeLinecap="round"
										strokeLinejoin="round"
										strokeWidth={2}
										d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"
									/>
								</svg>
							)}
						</div>
						<div>
							<p className="text-sm font-medium text-foreground">
								{preferences.globalOptOut ? "All Notifications Disabled" : "Notifications Enabled"}
							</p>
							<p className="text-xs text-muted-foreground">
								{preferences.globalOptOut
									? "You won't receive any email notifications"
									: "You'll receive notifications based on your preferences below"}
							</p>
						</div>
					</div>
					<Button
						variant={preferences.globalOptOut ? "primary" : "outline"}
						size="sm"
						onClick={handleGlobalOptOutToggle}
						disabled={isUpdating}
					>
						{preferences.globalOptOut ? "Enable" : "Disable All"}
					</Button>
				</div>

				{/* Event-Specific Toggles */}
				<div
					className={cn(
						"space-y-2 transition-opacity",
						preferences.globalOptOut && "opacity-50 pointer-events-none",
					)}
				>
					<p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
						Notification Types
					</p>
					{NOTIFICATION_EVENTS.map((event) => {
						const isEnabled = isEventEnabled(event.type);
						const channels = getEventChannels(event.type);
						const isToggling =
							updateEventMutation.isPending &&
							updateEventMutation.variables?.eventType === event.type;

						return (
							<div
								key={event.type}
								className={cn(
									"p-3 rounded-lg border transition-all",
									isEnabled ? "border-primary/30 bg-primary/5" : "border-border bg-muted/30",
									isUpdating && "cursor-not-allowed",
								)}
							>
								<div className="flex items-center justify-between">
									<div className="flex-1 min-w-0">
										<p className="text-sm font-medium text-foreground">{event.label}</p>
										<p className="text-xs text-muted-foreground truncate">
											{event.userDescription}
										</p>
									</div>
									<button
										type="button"
										onClick={() => handleEventToggle(event.type)}
										disabled={isUpdating || preferences.globalOptOut}
										className="flex-shrink-0 ml-3"
									>
										<div
											className={cn(
												"w-10 h-6 rounded-full p-1 transition-colors",
												isEnabled ? "bg-primary" : "bg-toggle-track-off",
												isToggling && "animate-pulse",
											)}
										>
											<div
												className={cn(
													"w-4 h-4 rounded-full bg-toggle-knob transition-transform",
													isEnabled && "translate-x-4",
												)}
											/>
										</div>
									</button>
								</div>

								{/* Channel toggles */}
								{isEnabled && (
									<div className="flex items-center gap-3 mt-2 pt-2 border-t border-border/50">
										<span className="text-[10px] text-muted-foreground uppercase tracking-wide">
											Channels:
										</span>
										{getEventChannelOptions(event.type).map((ch) => {
											const isActive = channels.includes(ch.value);
											return (
												<label key={ch.value} className="flex items-center gap-1.5 cursor-pointer">
													<input
														type="checkbox"
														checked={isActive}
														onChange={() => handleChannelToggle(event.type, ch.value)}
														disabled={isUpdating}
														className="w-3.5 h-3.5 rounded border-border text-primary focus:ring-primary/20"
													/>
													<span className="text-xs text-muted-foreground">{ch.label}</span>
												</label>
											);
										})}
									</div>
								)}
							</div>
						);
					})}
				</div>

				{/* Reminder Time Selector */}
				<div
					className={cn(
						"pt-4 border-t border-border transition-opacity",
						preferences.globalOptOut && "opacity-50 pointer-events-none",
					)}
				>
					<label
						htmlFor="reminder-time"
						className="block text-xs font-medium text-muted-foreground mb-1.5"
					>
						Check-in Reminder Timing
					</label>
					<select
						id="reminder-time"
						value={preferences.reminderMinutes ?? "15"}
						onChange={(e) => handleReminderChange(e.target.value as ReminderMinutes)}
						disabled={isUpdating || preferences.globalOptOut}
						className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 disabled:opacity-50"
					>
						{REMINDER_OPTIONS.map((option) => (
							<option key={option.value} value={option.value}>
								{option.label}
							</option>
						))}
					</select>
					<p className="text-xs text-muted-foreground mt-1">
						How far in advance you'll receive check-in reminders
					</p>
				</div>
			</div>
		</div>
	);
}
