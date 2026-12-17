import { Card, CardContent, Spinner } from "@/components";
import { useSetupStatus } from "@/hooks/useSetupStatus";
import { useNavigate } from "react-router-dom";
import { SettingsPageLayout } from "./components/SettingsPageLayout";

function StatusBadge({ connected }: { connected: boolean }) {
	return (
		<span
			className={
				connected
					? "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-pop-100 text-pop-700"
					: "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium bg-gray-100 text-gray-600"
			}
		>
			{connected ? "Configured" : "Not configured"}
		</span>
	);
}

export function IntegrationsPage() {
	const navigate = useNavigate();

	const { data: status, isLoading } = useSetupStatus();
	const slackConnected = status?.slack ?? false;
	const gcalConnected = status?.googleCalendar ?? false;

	return (
		<SettingsPageLayout title="Integrations">
			<p className="text-muted-foreground mb-6 -mt-2">
				Optional services. Both are configured on the server when the app is deployed.
			</p>

			<div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
				{/* Slack Card */}
				<Card className="flex flex-col hover:border-gray-200 transition-colors">
					<CardContent className="flex flex-col flex-1 pt-5">
						<div className="flex items-center justify-between mb-3">
							<div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#4A154B] flex-shrink-0">
								<svg
									aria-hidden="true"
									viewBox="0 0 24 24"
									className="h-6 w-6 text-white"
									fill="currentColor"
								>
									<path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zM18.956 8.834a2.528 2.528 0 0 1 2.522-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.522V8.834zm-1.27 0a2.528 2.528 0 0 1-2.523 2.521 2.527 2.527 0 0 1-2.52-2.521V2.522A2.527 2.527 0 0 1 15.163 0a2.528 2.528 0 0 1 2.523 2.522v6.312zM15.163 18.956a2.528 2.528 0 0 1 2.523 2.522A2.528 2.528 0 0 1 15.163 24a2.527 2.527 0 0 1-2.52-2.522v-2.522h2.52zm0-1.27a2.527 2.527 0 0 1-2.52-2.523 2.527 2.527 0 0 1 2.52-2.52h6.315A2.528 2.528 0 0 1 24 15.163a2.528 2.528 0 0 1-2.522 2.523h-6.315z" />
								</svg>
							</div>
							{isLoading ? <Spinner size="sm" /> : <StatusBadge connected={slackConnected} />}
						</div>
						<h3 className="text-base font-semibold mb-1">Slack</h3>
						<p className="text-sm text-muted-foreground flex-1">
							Send booking notifications as Slack direct messages
						</p>
						<button
							type="button"
							onClick={() => navigate("/settings/integrations/slack")}
							className="text-sm font-medium text-pop-600 hover:text-pop-700 transition-colors mt-3 self-start"
						>
							{slackConnected ? "View" : "Set up"} &rarr;
						</button>
					</CardContent>
				</Card>

				{/* Google Calendar Card */}
				<Card className="flex flex-col hover:border-gray-200 transition-colors">
					<CardContent className="flex flex-col flex-1 pt-5">
						<div className="flex items-center justify-between mb-3">
							<div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white border border-gray-200 flex-shrink-0">
								<svg aria-hidden="true" viewBox="0 0 24 24" className="h-6 w-6">
									<path d="M18.316 5.684H24v12.632h-5.684V5.684z" fill="#1967D2" />
									<path d="M5.684 24l-5.684-5.684h5.684V24z" fill="#1967D2" />
									<path d="M18.316 5.684V0L24 5.684h-5.684z" fill="#1967D2" />
									<path d="M5.684 5.684H0v12.632h5.684V5.684z" fill="#4285F4" />
									<path d="M5.684 18.316H18.316V5.684H5.684v12.632z" fill="#FFFFFF" />
									<path d="M9.2 9.5h5.6v1H9.2zm0 2h5.6v1H9.2zm0 2h3.5v1H9.2z" fill="#4285F4" />
									<path d="M18.316 18.316H5.684V24h12.632v-5.684z" fill="#34A853" />
									<path d="M18.316 18.316H24v5.684h-5.684v-5.684z" fill="#188038" />
									<path d="M0 5.684h5.684V0L0 5.684z" fill="#4285F4" />
									<path d="M0 18.316V24h5.684v-5.684H0z" fill="#1967D2" />
								</svg>
							</div>
							{isLoading ? <Spinner size="sm" /> : <StatusBadge connected={gcalConnected} />}
						</div>
						<h3 className="text-base font-semibold mb-1">Google Calendar</h3>
						<p className="text-sm text-muted-foreground flex-1">
							Sync meeting rooms with Google Calendar
						</p>
						<button
							type="button"
							onClick={() => navigate("/settings/integrations/google-calendar")}
							className="text-sm font-medium text-pop-600 hover:text-pop-700 transition-colors mt-3 self-start"
						>
							{gcalConnected ? "View" : "Set up"} &rarr;
						</button>
					</CardContent>
				</Card>
			</div>
		</SettingsPageLayout>
	);
}
