import { AlertBanner, Card, CardContent, CardHeader, CardTitle } from "@/components";
import { useSetupStatus } from "@/hooks/useSetupStatus";
import { googleCalendarSyncApi } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import { Calendar, CheckCircle2, XCircle } from "lucide-react";
import { SettingsPageLayout } from "./components";

export function GoogleCalendarSyncSettingsPage() {
	const { data: status, isLoading } = useSetupStatus();
	const configured = status?.googleCalendar ?? false;

	const { data, error } = useQuery({
		queryKey: ["google-calendar-resource-calendars"],
		queryFn: googleCalendarSyncApi.getResourceCalendars,
		enabled: configured,
	});
	const resourceCalendars = data?.calendars ?? [];

	if (isLoading) {
		return (
			<SettingsPageLayout>
				<div className="animate-pulse">Loading Google Calendar sync settings...</div>
			</SettingsPageLayout>
		);
	}

	return (
		<SettingsPageLayout title="Google Calendar Sync">
			<Card className="mb-6">
				<CardHeader>
					<CardTitle>Connection Status</CardTitle>
				</CardHeader>
				<CardContent>
					{configured ? (
						<div className="space-y-3">
							<span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-green-500/10 text-green-600">
								<CheckCircle2 className="h-3.5 w-3.5" />
								Configured
							</span>
							<p className="text-sm text-muted-foreground">
								Meeting rooms linked to a room calendar are synced every few minutes. Link a room
								from its Calendar tab in the Map Builder.
							</p>
						</div>
					) : (
						<div className="space-y-3">
							<span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-orange-500/10 text-orange-600">
								<XCircle className="h-3.5 w-3.5" />
								Not configured
							</span>
							<p className="text-sm text-muted-foreground">
								Calendar sync is set up on the server, not here. Whoever deployed the app does this
								once:
							</p>
							<ol className="list-decimal list-inside text-sm text-muted-foreground space-y-1.5">
								<li>
									In Google Cloud, create a service account, enable the Calendar API and give the
									account domain-wide delegation.
								</li>
								<li>In Google Workspace, create a user for the app to act as.</li>
								<li>
									Store the service account key as the <code>GOOGLE_SA_KEY</code> secret and that
									user's address as <code>GOOGLE_BOT_USER</code>, then deploy again.
								</li>
							</ol>
							<p className="text-sm text-muted-foreground">
								<code>SETUP.md</code> in the repository has the full checklist.
							</p>
						</div>
					)}
				</CardContent>
			</Card>

			{error && (
				<AlertBanner
					variant="error"
					message={error instanceof Error ? error.message : "Failed to load room calendars"}
					className="mb-4"
				/>
			)}

			{configured && resourceCalendars.length > 0 && (
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							Room Calendars
							<span className="text-sm font-normal text-muted-foreground">
								({resourceCalendars.length})
							</span>
						</CardTitle>
					</CardHeader>
					<CardContent>
						<div className="overflow-x-auto">
							<table className="w-full text-sm">
								<thead>
									<tr className="border-b border-border text-left">
										<th className="pb-2 pr-4 font-medium text-muted-foreground">Name</th>
										<th className="pb-2 pr-4 font-medium text-muted-foreground">Calendar ID</th>
										<th className="pb-2 pr-4 font-medium text-muted-foreground">Capacity</th>
										<th className="pb-2 font-medium text-muted-foreground">Building / Floor</th>
									</tr>
								</thead>
								<tbody>
									{resourceCalendars.map((cal) => (
										<tr key={cal.resourceId} className="border-b border-border/50">
											<td className="py-2 pr-4 text-foreground">
												<div className="flex items-center gap-2">
													<Calendar className="h-4 w-4 text-muted-foreground shrink-0" />
													{cal.name}
												</div>
											</td>
											<td className="py-2 pr-4 text-muted-foreground font-mono text-xs">
												{cal.calendarId}
											</td>
											<td className="py-2 pr-4 text-muted-foreground">{cal.capacity ?? "—"}</td>
											<td className="py-2 text-muted-foreground">
												{[cal.buildingId, cal.floorName].filter(Boolean).join(" / ") || "—"}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					</CardContent>
				</Card>
			)}
		</SettingsPageLayout>
	);
}
