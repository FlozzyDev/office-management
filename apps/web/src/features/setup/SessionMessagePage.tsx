import { Button } from "@/components";
import { AppLogo } from "@/components/branding";
import { LOGOUT_URL } from "@/lib/app";

interface SessionMessagePageProps {
	kind: "account_suspended" | "error";
}

const MESSAGES = {
	account_suspended: {
		title: "Your account is suspended",
		body: "Ask an administrator of this workspace to restore your access.",
	},
	error: {
		title: "Could not load the app",
		body: "The server did not answer. Check your connection and try again.",
	},
};

export function SessionMessagePage({ kind }: SessionMessagePageProps) {
	const { title, body } = MESSAGES[kind];

	return (
		<div className="min-h-screen flex items-center justify-center p-6 bg-muted/30">
			<div className="w-full max-w-md bg-card border border-gray-100 rounded-2xl p-8 shadow-sm text-center">
				<AppLogo className="justify-center" />
				<h1 className="text-xl font-semibold text-foreground mt-6">{title}</h1>
				<p className="text-sm text-muted-foreground mt-1">{body}</p>
				<div className="mt-6 flex justify-center gap-2">
					{kind === "error" && <Button onClick={() => window.location.reload()}>Try again</Button>}
					<Button variant="outline" onClick={() => window.location.assign(LOGOUT_URL)}>
						Sign out
					</Button>
				</div>
			</div>
		</div>
	);
}
