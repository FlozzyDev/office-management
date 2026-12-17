import { AlertBanner, Card, CardContent, CardHeader, CardTitle } from "@/components";
import {
	type NotificationChannel,
	type NotificationEventType,
	type OrgNotificationConfig,
	type ReminderMinutes,
	settingsApi,
} from "@/lib/api";
import { useSetupStatus } from "@/hooks/useSetupStatus";
import { NOTIFICATION_EVENTS } from "@/lib/notification-constants";
import { cn } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { SettingsPageLayout } from "./components/SettingsPageLayout";

/**
 * Reminder time options
 */
const REMINDER_OPTIONS: Array<{ value: ReminderMinutes; label: string }> = [
	{ value: "5", label: "5 minutes" },
	{ value: "10", label: "10 minutes" },
	{ value: "15", label: "15 minutes" },
	{ value: "30", label: "30 minutes" },
	{ value: "60", label: "1 hour" },
];

export function NotificationSettingsPage() {
	const queryClient = useQueryClient();

	const { data: setupStatus } = useSetupStatus();
	const slackConnected = setupStatus?.slack ?? false;

	// Fetch current notification config
	const { data, isLoading, error } = useQuery({
		queryKey: ["org-notification-config"],
		queryFn: settingsApi.getNotificationConfig,
	});

	const config: OrgNotificationConfig = data?.config ?? {
		eventRules: [],
		defaultReminderMinutes: "15",
	};

	// Update config mutation
	const updateConfigMutation = useMutation({
		mutationFn: settingsApi.updateNotificationConfig,
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["org-notification-config"] });
			toast.success("Notification settings updated");
		},
		onError: (err) => {
			const message = err instanceof Error ? err.message : "Failed to update settings";
			toast.error(message);
		},
	});

	// Helper to check if an event is enabled
	const isEventEnabled = (eventType: NotificationEventType): boolean => {
		const rule = config.eventRules.find((r) => r.eventType === eventType);
		// Default to enabled if no rule
		return rule?.enabled ?? true;
	};

	// Helper to get channels for an event
	const getEventChannels = (eventType: NotificationEventType): string[] => {
		const rule = config.eventRules.find((r) => r.eventType === eventType);
		return rule?.channels ?? ["email"];
	};

	// Handle event toggle
	const handleEventToggle = (eventType: NotificationEventType) => {
		const currentEnabled = isEventEnabled(eventType);
		const existingRules = config.eventRules.filter((r) => r.eventType !== eventType);

		updateConfigMutation.mutate({
			eventRules: [
				...existingRules.map((r) => ({
					eventType: r.eventType,
					enabled: r.enabled,
					channels: r.channels,
				})),
				{
					eventType,
					enabled: !currentEnabled,
					channels: getEventChannels(eventType),
				},
			],
		});
	};

	// Handle channel toggle for an event
	const handleChannelToggle = (eventType: NotificationEventType, channel: NotificationChannel) => {
		const currentChannels = getEventChannels(eventType);
		const hasChannel = currentChannels.includes(channel);

		let newChannels: string[];
		if (hasChannel) {
			newChannels = currentChannels.filter((c) => c !== channel);
			if (newChannels.length === 0) return; // Keep at least one
		} else {
			newChannels = [...currentChannels, channel];
		}

		const existingRules = config.eventRules.filter((r) => r.eventType !== eventType);

		updateConfigMutation.mutate({
			eventRules: [
				...existingRules.map((r) => ({
					eventType: r.eventType,
					enabled: r.enabled,
					channels: r.channels,
				})),
				{
					eventType,
					enabled: isEventEnabled(eventType),
					channels: newChannels,
				},
			],
		});
	};

	// Handle reminder minutes change
	const handleReminderChange = (minutes: ReminderMinutes) => {
		updateConfigMutation.mutate({
			defaultReminderMinutes: minutes,
		});
	};

	const isUpdating = updateConfigMutation.isPending;

	if (isLoading) {
		return (
			<SettingsPageLayout>
				<div className="animate-pulse">Loading notification settings...</div>
			</SettingsPageLayout>
		);
	}

	if (error) {
		return (
			<SettingsPageLayout>
				<AlertBanner
					variant="error"
					message={error instanceof Error ? error.message : "Failed to load notification settings"}
				/>
			</SettingsPageLayout>
		);
	}

	return (
		<SettingsPageLayout title="Notification Settings">
			<div className="max-w-5xl space-y-5">
				{/* Events card — 4 events arranged in a 2-col grid on md+ so the page
				    fits without scrolling on a typical desktop. */}
				<Card>
					<CardHeader>
						<CardTitle>Notifications</CardTitle>
						<p className="text-sm text-muted-foreground mt-1">
							Choose which notifications are sent to users in your organization
						</p>
					</CardHeader>
					<CardContent>
						<div className="grid grid-cols-1 md:grid-cols-2 gap-3">
							{NOTIFICATION_EVENTS.map((event) => {
								const isEnabled = isEventEnabled(event.type);
								const isToggling =
									updateConfigMutation.isPending &&
									updateConfigMutation.variables?.eventRules?.some(
										(r) => r.eventType === event.type,
									);

								const channels = getEventChannels(event.type);

								return (
									<div
										key={event.type}
										className={cn(
											"p-4 rounded-xl border border-gray-100 transition-all",
											isEnabled ? "bg-pop-50/60" : "bg-muted/30",
											isUpdating && "cursor-not-allowed opacity-70",
										)}
									>
										<button
											type="button"
											onClick={() => handleEventToggle(event.type)}
											disabled={isUpdating}
											className="cursor-pointer w-full flex items-center justify-between text-left gap-4"
										>
											<div className="flex-1 min-w-0">
												<p className="text-sm font-medium text-foreground">{event.label}</p>
												<p className="text-xs text-muted-foreground mt-0.5">
													{event.adminDescription}
												</p>
											</div>
											<div
												className={cn(
													"w-12 h-7 rounded-full p-1 transition-colors flex-shrink-0",
													isEnabled ? "bg-pop-500" : "bg-gray-300",
													isToggling && "animate-pulse",
												)}
											>
												<div
													className={cn(
														"w-5 h-5 rounded-full bg-toggle-knob transition-transform shadow-sm",
														isEnabled && "translate-x-5",
													)}
												/>
											</div>
										</button>

										{/* Channel checkboxes — only when enabled */}
										{isEnabled && (
											<div className="flex items-center gap-3 mt-3 pt-3 border-t border-border/50">
												<span className="text-[10px] text-muted-foreground uppercase tracking-wide">
													Channels:
												</span>
												<label className="flex items-center gap-1.5 cursor-pointer">
													<input
														type="checkbox"
														checked={channels.includes("email")}
														onChange={() => handleChannelToggle(event.type, "email")}
														disabled={isUpdating}
														className="w-3.5 h-3.5 rounded border-border text-primary focus:ring-primary/20"
													/>
													<span className="text-xs text-muted-foreground">Email</span>
												</label>
												{slackConnected && (
													<label className="flex items-center gap-1.5 cursor-pointer">
														<input
															type="checkbox"
															checked={channels.includes("slack")}
															onChange={() => handleChannelToggle(event.type, "slack")}
															disabled={isUpdating}
															className="w-3.5 h-3.5 rounded border-border text-primary focus:ring-primary/20"
														/>
														<span className="text-xs text-muted-foreground">Slack</span>
													</label>
												)}
											</div>
										)}
									</div>
								);
							})}
						</div>
					</CardContent>
				</Card>

				{/* Bottom row — reminder timing alongside the user-preference note,
				    so the small dropdown isn't an entire row to itself. */}
				<div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
					<Card>
						<CardHeader>
							<CardTitle>Default Reminder Timing</CardTitle>
							<p className="text-sm text-muted-foreground mt-1">
								How far in advance check-in reminders are sent to users
							</p>
						</CardHeader>
						<CardContent>
							<label
								htmlFor="reminder-minutes"
								className="block text-sm font-medium text-muted-foreground mb-2"
							>
								Reminder sent before reservation
							</label>
							<select
								id="reminder-minutes"
								value={config.defaultReminderMinutes}
								onChange={(e) => handleReminderChange(e.target.value as ReminderMinutes)}
								disabled={isUpdating}
								className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 disabled:opacity-50"
							>
								{REMINDER_OPTIONS.map((option) => (
									<option key={option.value} value={option.value}>
										{option.label}
									</option>
								))}
							</select>
							<p className="text-xs text-muted-foreground mt-2">
								Users can customize their own reminder timing in their profile
							</p>
						</CardContent>
					</Card>

					<div className="bg-blue-50/60 border border-blue-200/70 rounded-2xl p-5">
						<div className="flex items-start gap-3">
							<svg
								className="w-5 h-5 text-blue-600 flex-shrink-0 mt-0.5"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								aria-hidden="true"
							>
								<path
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeWidth={2}
									d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
								/>
							</svg>
							<div>
								<p className="text-sm font-medium text-blue-900">Individual User Preferences</p>
								<p className="text-sm text-blue-800/80 mt-1">
									Users can customize their own notification preferences in their profile. They can
									disable specific notification types or opt out entirely. Organization settings
									here set the defaults.
								</p>
							</div>
						</div>
					</div>
				</div>
			</div>
		</SettingsPageLayout>
	);
}
