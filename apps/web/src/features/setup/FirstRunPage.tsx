import { Button, Input, TimezoneSelect } from "@/components";
import { AppLogo } from "@/components/branding";
import { SETTINGS_QUERY_KEY, useSettings } from "@/hooks/useSettings";
import { placesApi, settingsApi } from "@/lib/api";
import { DEFAULT_WEEKLY_SCHEDULE } from "@/lib/working-days";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

/** Shown once to the Owner: organization name, timezone and the first site. */
export function FirstRunPage() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const { data: settings } = useSettings();

	const [name, setName] = useState("");
	const [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
	const [siteName, setSiteName] = useState("");

	useEffect(() => {
		if (settings) setName(settings.name);
	}, [settings]);

	const finish = useMutation({
		mutationFn: async () => {
			await settingsApi.update({ name: name.trim(), timezone });
			const sites = await placesApi.listByType("Site");
			if (sites.length === 0) {
				await placesApi.create({
					name: siteName.trim(),
					type: "Site",
					parent_id: null,
					working_hours_config: { timezone, inherits: false, schedule: DEFAULT_WEEKLY_SCHEDULE },
				});
			}
			return settingsApi.update({ setupCompleted: true });
		},
		onSuccess: (updated) => {
			queryClient.setQueryData(SETTINGS_QUERY_KEY, updated);
			queryClient.invalidateQueries({ queryKey: ["places"] });
			navigate("/maps", { replace: true });
		},
		onError: (err) => {
			toast.error(err instanceof Error ? err.message : "Could not save. Try again.");
		},
	});

	const canSubmit = name.trim().length > 0 && siteName.trim().length > 0;

	return (
		<div className="min-h-screen flex items-center justify-center p-6 bg-muted/30">
			<form
				className="w-full max-w-md bg-card border border-gray-100 rounded-2xl p-8 shadow-sm space-y-5"
				onSubmit={(e) => {
					e.preventDefault();
					if (canSubmit) finish.mutate();
				}}
			>
				<AppLogo showWordmark />
				<div>
					<h1 className="text-xl font-semibold text-foreground">Welcome</h1>
					<p className="text-sm text-muted-foreground mt-1">
						Three things before you start. You can change all of them later.
					</p>
				</div>

				<Input
					id="org-name"
					label="Organization name"
					value={name}
					onChange={(e) => setName(e.target.value)}
					maxLength={100}
					required
				/>

				<div className="space-y-1">
					<span className="block text-sm font-medium text-foreground">Timezone</span>
					<TimezoneSelect value={timezone} onChange={setTimezone} />
				</div>

				<Input
					id="site-name"
					label="First site"
					value={siteName}
					onChange={(e) => setSiteName(e.target.value)}
					placeholder="Head office"
					required
				/>

				<Button type="submit" className="w-full" disabled={!canSubmit} isLoading={finish.isPending}>
					Continue
				</Button>
			</form>
		</div>
	);
}
