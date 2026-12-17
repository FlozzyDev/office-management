import {
	Button,
	Card,
	CardContent,
	CardHeader,
	CardTitle,
	Input,
	TimezoneSelect,
} from "@/components";
import { SETTINGS_QUERY_KEY } from "@/hooks/useSettings";
import { type Settings, settingsApi } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

export function OrganizationNameCard({ settings }: { settings: Settings }) {
	const queryClient = useQueryClient();
	const [name, setName] = useState(settings.name);
	const [timezone, setTimezone] = useState(settings.timezone);
	const [isSaving, setIsSaving] = useState(false);

	const trimmed = name.trim();
	const isDirty =
		trimmed.length > 0 && (trimmed !== settings.name || timezone !== settings.timezone);

	async function handleSave(e: React.FormEvent) {
		e.preventDefault();
		setIsSaving(true);
		try {
			const updated = await settingsApi.update({ name: trimmed, timezone });
			queryClient.setQueryData(SETTINGS_QUERY_KEY, updated);
			toast.success("Organization updated");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Failed to update organization");
		} finally {
			setIsSaving(false);
		}
	}

	return (
		<Card className="h-full flex flex-col">
			<CardHeader>
				<CardTitle>Name and Timezone</CardTitle>
			</CardHeader>
			<CardContent className="flex-1 flex flex-col">
				<form onSubmit={handleSave} className="flex flex-1 flex-col">
					<div className="space-y-4">
						<Input
							id="orgName"
							label="Organization Name"
							value={name}
							onChange={(e) => setName(e.target.value)}
							placeholder="Enter organization name"
							maxLength={100}
							required
						/>

						<div className="space-y-1">
							<div className="block text-sm font-medium text-foreground">Default Timezone</div>
							<TimezoneSelect value={timezone} onChange={setTimezone} />
						</div>
					</div>

					<div className="mt-auto flex justify-end pt-4">
						<Button type="submit" isLoading={isSaving} disabled={!isDirty || isSaving}>
							Save Changes
						</Button>
					</div>
				</form>
			</CardContent>
		</Card>
	);
}
