import { Card, CardContent, CardHeader, CardTitle } from "@/components";
import { useSetupStatus } from "@/hooks/useSetupStatus";
import { SettingsPageLayout } from "./components/SettingsPageLayout";

export function SlackIntegrationPage() {
	const { data: status, isLoading } = useSetupStatus();

	if (isLoading) {
		return (
			<SettingsPageLayout>
				<div className="animate-pulse">Loading integration status...</div>
			</SettingsPageLayout>
		);
	}

	return (
		<SettingsPageLayout title="Slack Integration">
			<div className="space-y-6 max-w-2xl">
				<Card>
					<CardHeader>
						<div className="flex items-center gap-3">
							<div className="w-10 h-10 rounded-xl bg-[#4A154B] flex items-center justify-center flex-shrink-0">
								<svg
									className="w-6 h-6 text-white"
									viewBox="0 0 24 24"
									fill="currentColor"
									aria-hidden="true"
								>
									<path d="M5.042 15.165a2.528 2.528 0 0 1-2.52 2.523A2.528 2.528 0 0 1 0 15.165a2.527 2.527 0 0 1 2.522-2.52h2.52v2.52zm1.271 0a2.527 2.527 0 0 1 2.521-2.52 2.527 2.527 0 0 1 2.521 2.52v6.313A2.528 2.528 0 0 1 8.834 24a2.528 2.528 0 0 1-2.521-2.522v-6.313zM8.834 5.042a2.528 2.528 0 0 1-2.521-2.52A2.528 2.528 0 0 1 8.834 0a2.528 2.528 0 0 1 2.521 2.522v2.52H8.834zm0 1.271a2.528 2.528 0 0 1 2.521 2.521 2.528 2.528 0 0 1-2.521 2.521H2.522A2.528 2.528 0 0 1 0 8.834a2.528 2.528 0 0 1 2.522-2.521h6.312zm10.124 2.521a2.528 2.528 0 0 1 2.52-2.521A2.528 2.528 0 0 1 24 8.834a2.528 2.528 0 0 1-2.522 2.521h-2.52V8.834zm-1.271 0a2.528 2.528 0 0 1-2.521 2.521 2.528 2.528 0 0 1-2.521-2.521V2.522A2.528 2.528 0 0 1 15.166 0a2.528 2.528 0 0 1 2.521 2.522v6.312zm-2.521 10.124a2.528 2.528 0 0 1 2.521 2.52A2.528 2.528 0 0 1 15.166 24a2.528 2.528 0 0 1-2.521-2.522v-2.52h2.521zm0-1.271a2.528 2.528 0 0 1-2.521-2.521 2.528 2.528 0 0 1 2.521-2.521h6.312A2.528 2.528 0 0 1 24 15.166a2.528 2.528 0 0 1-2.522 2.521h-6.312z" />
								</svg>
							</div>
							<div>
								<CardTitle>Slack</CardTitle>
								<p className="text-sm text-muted-foreground mt-0.5">
									Send notifications directly to users via Slack DM
								</p>
							</div>
						</div>
					</CardHeader>
					<CardContent>
						{status?.slack ? (
							<div className="space-y-4">
								<div className="flex items-center gap-2 text-sm">
									<div className="w-2 h-2 rounded-full bg-green-500" />
									<span className="font-medium text-green-700">Configured</span>
								</div>
								<p className="text-sm text-muted-foreground">
									Booking confirmations, check-in reminders and release notices are sent as direct
									messages. People are matched to Slack by email and can turn Slack messages on or
									off in their profile.
								</p>
							</div>
						) : (
							<div className="space-y-4">
								<div className="flex items-center gap-2 text-sm">
									<div className="w-2 h-2 rounded-full bg-gray-400" />
									<span className="text-muted-foreground">Not configured</span>
								</div>
								<p className="text-sm text-muted-foreground">
									Slack is set up on the server, not here. Whoever deployed the app does this once:
								</p>
								<ol className="list-decimal list-inside text-sm text-muted-foreground space-y-1.5">
									<li>
										Create a Slack app from <code>slack-manifest.json</code> in the repository.
									</li>
									<li>Install it to your workspace and copy the bot token.</li>
									<li>
										Store the token as the <code>SLACK_BOT_TOKEN</code> secret (
										<code>wrangler secret put SLACK_BOT_TOKEN</code>) and deploy again.
									</li>
								</ol>
							</div>
						)}
					</CardContent>
				</Card>
			</div>
		</SettingsPageLayout>
	);
}
