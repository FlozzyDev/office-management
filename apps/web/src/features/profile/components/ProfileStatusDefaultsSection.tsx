import { Button } from "@/components";
import { userStatusApi } from "@/lib/api";
import type { DailyStatusType, StatusDefaults } from "@/lib/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

/**
 * Status defaults section for user profile
 * Allows setting default work status for each day of the week
 */
export function ProfileStatusDefaultsSection() {
	const queryClient = useQueryClient();

	// Fetch current defaults
	const { data: defaultsData, isLoading } = useQuery({
		queryKey: ["status-defaults"],
		queryFn: userStatusApi.getDefaults,
	});

	// Update defaults mutation
	const updateDefaultsMutation = useMutation({
		mutationFn: userStatusApi.updateDefaults,
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["status-defaults"] });
			queryClient.invalidateQueries({ queryKey: ["my-status"] });
			toast.success("Work schedule updated");
		},
		onError: () => {
			toast.error("Failed to update work schedule");
		},
	});

	const defaults = defaultsData?.statusDefaults ?? {};

	const handleDayChange = (day: keyof StatusDefaults, value: DailyStatusType | "") => {
		const newDefaults = {
			...defaults,
			[day]: value || undefined,
		};
		updateDefaultsMutation.mutate(newDefaults);
	};

	const WEEKDAYS: Array<{
		key: keyof StatusDefaults;
		label: string;
		shortLabel: string;
	}> = [
		{ key: "monday", label: "Monday", shortLabel: "Mon" },
		{ key: "tuesday", label: "Tuesday", shortLabel: "Tue" },
		{ key: "wednesday", label: "Wednesday", shortLabel: "Wed" },
		{ key: "thursday", label: "Thursday", shortLabel: "Thu" },
		{ key: "friday", label: "Friday", shortLabel: "Fri" },
		{ key: "saturday", label: "Saturday", shortLabel: "Sat" },
		{ key: "sunday", label: "Sunday", shortLabel: "Sun" },
	];

	const STATUS_OPTIONS: Array<{ value: DailyStatusType | ""; label: string }> = [
		{ value: "", label: "No default" },
		{ value: "in_office", label: "In Office" },
		{ value: "remote", label: "Remote" },
		{ value: "ooo", label: "OOO" },
		{ value: "na", label: "N/A" },
		{ value: "disabled", label: "Disabled (hide day)" },
	];

	if (isLoading) {
		return (
			<div className="bg-card border border-border rounded-xl p-6">
				<div className="animate-pulse">
					<div className="h-4 w-32 bg-muted rounded mb-4" />
					<div className="space-y-2">
						{[1, 2, 3, 4, 5].map((i) => (
							<div key={i} className="h-10 bg-muted rounded" />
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
					className="w-5 h-5 text-blue-500"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					aria-hidden="true"
				>
					<path
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth={2}
						d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
					/>
				</svg>
				<div>
					<h3 className="text-sm font-semibold text-foreground">Default Work Schedule</h3>
					<p className="text-xs text-muted-foreground mt-0.5">
						Set your typical work status for each day of the week
					</p>
				</div>
			</div>

			<div className="space-y-3">
				{WEEKDAYS.map((day) => (
					<div key={day.key} className="flex items-center justify-between gap-4">
						<span className="text-sm text-foreground w-24">{day.label}</span>
						<select
							value={defaults[day.key] ?? ""}
							onChange={(e) => handleDayChange(day.key, e.target.value as DailyStatusType | "")}
							disabled={updateDefaultsMutation.isPending}
							className="flex-1 px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 disabled:opacity-50"
						>
							{STATUS_OPTIONS.map((option) => (
								<option key={option.value} value={option.value}>
									{option.label}
								</option>
							))}
						</select>
					</div>
				))}

				{/* Quick presets */}
				<div className="pt-3 border-t border-border">
					<p className="text-xs text-muted-foreground mb-2">Quick presets:</p>
					<div className="flex gap-2 flex-wrap">
						<Button
							variant="outline"
							size="sm"
							onClick={() =>
								updateDefaultsMutation.mutate({
									monday: "in_office",
									tuesday: "in_office",
									wednesday: "in_office",
									thursday: "in_office",
									friday: "in_office",
									saturday: "disabled",
									sunday: "disabled",
								})
							}
							disabled={updateDefaultsMutation.isPending}
						>
							Office (M-F)
						</Button>
						<Button
							variant="outline"
							size="sm"
							onClick={() =>
								updateDefaultsMutation.mutate({
									monday: "remote",
									tuesday: "remote",
									wednesday: "remote",
									thursday: "remote",
									friday: "remote",
									saturday: "disabled",
									sunday: "disabled",
								})
							}
							disabled={updateDefaultsMutation.isPending}
						>
							Remote (M-F)
						</Button>
						<Button
							variant="outline"
							size="sm"
							onClick={() =>
								updateDefaultsMutation.mutate({
									monday: "in_office",
									tuesday: "in_office",
									wednesday: "remote",
									thursday: "in_office",
									friday: "remote",
									saturday: "disabled",
									sunday: "disabled",
								})
							}
							disabled={updateDefaultsMutation.isPending}
						>
							Hybrid (3/2)
						</Button>
						<Button
							variant="ghost"
							size="sm"
							onClick={() =>
								updateDefaultsMutation.mutate({
									monday: undefined,
									tuesday: undefined,
									wednesday: undefined,
									thursday: undefined,
									friday: undefined,
									saturday: undefined,
									sunday: undefined,
								})
							}
							disabled={updateDefaultsMutation.isPending}
						>
							Clear All
						</Button>
					</div>
				</div>
			</div>
		</div>
	);
}
