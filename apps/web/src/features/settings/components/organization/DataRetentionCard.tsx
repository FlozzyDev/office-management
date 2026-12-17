import { Button, Card, CardContent, CardHeader, CardTitle, Input } from "@/components";
import { SETTINGS_QUERY_KEY } from "@/hooks/useSettings";
import { type Settings, settingsApi } from "@/lib/api";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

const MIN_DAYS = 30;
const MAX_DAYS = 3650;

export function DataRetentionCard({ settings }: { settings: Settings }) {
	const queryClient = useQueryClient();
	const [days, setDays] = useState(String(settings.auditRetentionDays));
	const [isSaving, setIsSaving] = useState(false);

	const value = Number(days);
	const isValid = Number.isInteger(value) && value >= MIN_DAYS && value <= MAX_DAYS;
	const isDirty = value !== settings.auditRetentionDays;

	async function handleSave(e: React.FormEvent) {
		e.preventDefault();
		setIsSaving(true);
		try {
			const updated = await settingsApi.update({ auditRetentionDays: value });
			queryClient.setQueryData(SETTINGS_QUERY_KEY, updated);
			toast.success("Retention updated");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Failed to update retention");
		} finally {
			setIsSaving(false);
		}
	}

	return (
		<Card className="h-full">
			<CardHeader>
				<CardTitle>Data Retention</CardTitle>
			</CardHeader>
			<CardContent>
				<form onSubmit={handleSave} className="flex items-start justify-between gap-4">
					<div className="min-w-0 flex-1">
						<p className="text-sm font-medium text-foreground">Audit log (days)</p>
						<p className="text-xs text-muted-foreground">
							Audit entries older than this are deleted. Between {MIN_DAYS} and {MAX_DAYS} days.
						</p>
					</div>
					<div className="flex items-center gap-2 flex-shrink-0">
						<Input
							type="number"
							value={days}
							onChange={(e) => setDays(e.target.value)}
							min={MIN_DAYS}
							max={MAX_DAYS}
							className="w-24 text-center"
							aria-label="Audit log retention in days"
						/>
						<Button type="submit" isLoading={isSaving} disabled={!isValid || !isDirty || isSaving}>
							Save
						</Button>
					</div>
				</form>
			</CardContent>
		</Card>
	);
}
