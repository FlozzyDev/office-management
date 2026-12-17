import { Spinner } from "@/components";
import { AppLogo } from "@/components/branding";
import { useSetupStatus } from "@/hooks/useSetupStatus";
import { cn } from "@/lib/utils";

interface Item {
	label: string;
	done: boolean;
	help: string;
	optional?: boolean;
}

export function SetupRequiredPage() {
	const { data: status, isLoading, isError } = useSetupStatus();

	if (isLoading) {
		return (
			<div className="min-h-screen flex items-center justify-center">
				<Spinner size="lg" />
			</div>
		);
	}

	const items: Item[] = status
		? [
				{
					label: "Cloudflare Access",
					done: status.access,
					help: "Turn on Access for the Worker, then set ACCESS_TEAM_DOMAIN and ACCESS_AUD.",
				},
				{
					label: "Owner",
					done: status.owner,
					help: "Set OWNER_EMAIL to the address of the person who will administer the app.",
				},
				{
					label: "Email",
					done: status.email,
					help: "Set RESEND_API_KEY if you have a sending domain.",
					optional: true,
				},
				{
					label: "Google Calendar",
					done: status.googleCalendar,
					help: "Set GOOGLE_SA_KEY and GOOGLE_BOT_USER to sync meeting rooms.",
					optional: true,
				},
				{
					label: "Slack",
					done: status.slack,
					help: "Set SLACK_BOT_TOKEN to send booking messages.",
					optional: true,
				},
			]
		: [];

	return (
		<div className="min-h-screen flex items-center justify-center p-6 bg-muted/30">
			<div className="w-full max-w-lg bg-card border border-gray-100 rounded-2xl p-8 shadow-sm">
				<AppLogo showWordmark />
				<h1 className="text-xl font-semibold text-foreground mt-6">Setup is not finished</h1>
				<p className="text-sm text-muted-foreground mt-1">
					The app serves no data until sign-in is configured. Follow <code>SETUP.md</code> in the
					repository, deploy again, then reload this page.
				</p>

				{isError && (
					<p className="text-sm text-destructive mt-4">Could not read the setup status.</p>
				)}

				<ul className="mt-6 space-y-3">
					{items.map((item) => (
						<li key={item.label} className="flex items-start gap-3">
							<span
								className={cn(
									"mt-1 h-2.5 w-2.5 rounded-full flex-shrink-0",
									item.done ? "bg-green-500" : item.optional ? "bg-gray-300" : "bg-orange-500",
								)}
							/>
							<div className="min-w-0">
								<p className="text-sm font-medium text-foreground">
									{item.label}
									<span className="ml-2 text-xs font-normal text-muted-foreground">
										{item.done ? "Configured" : item.optional ? "Optional" : "Missing"}
									</span>
								</p>
								{!item.done && <p className="text-xs text-muted-foreground">{item.help}</p>}
							</div>
						</li>
					))}
				</ul>
			</div>
		</div>
	);
}
