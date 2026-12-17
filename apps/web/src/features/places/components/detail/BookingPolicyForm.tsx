import { Input } from "@/components";
import type { BookingPolicyFields } from "@/lib/api";

/** Complete policy — every field resolved (defaults + base + edits) */
export type ResolvedBookingPolicy = Required<BookingPolicyFields>;

interface BookingPolicyFormProps {
	/** The EFFECTIVE policy, fully resolved — the form always shows real values */
	policy: ResolvedBookingPolicy;
	/** Called with the full updated policy on every edit */
	onChange: (policy: ResolvedBookingPolicy) => void;
	/** Whether a mutation is in progress */
	isLoading?: boolean;
	/** Read-only display mode — e.g. a space showing the building policy it follows */
	disabled?: boolean;
}

/**
 * BookingPolicyForm — plain controlled policy form.
 *
 * Shows the effective values pre-filled; editing a field just changes it.
 * There is NO override concept: the parent computes the effective policy
 * (defaults → space-type base → saved building/space policy) and saving
 * persists the complete policy object.
 *
 * Toggle-gated groups: booking window and check-in are off by default and
 * reveal their detail fields when switched on (auto-release is a further
 * sub-toggle inside check-in).
 */
export function BookingPolicyForm({
	policy,
	onChange,
	isLoading,
	disabled,
}: BookingPolicyFormProps) {
	const set = <K extends keyof ResolvedBookingPolicy>(key: K, value: ResolvedBookingPolicy[K]) => {
		onChange({ ...policy, [key]: value });
	};

	const inputsDisabled = (isLoading ?? false) || (disabled ?? false);
	const isAllDayOnly = policy.allowed_booking_modes === "all_day_only";

	return (
		<div className="space-y-5">
			{/* Booking Mode */}
			<div className="space-y-1.5">
				<label htmlFor="policy-booking-mode" className="block text-sm font-medium text-foreground">
					Booking Mode
				</label>
				<p className="text-xs text-muted-foreground">How users can book spaces of this type</p>
				<select
					id="policy-booking-mode"
					value={policy.allowed_booking_modes}
					onChange={(e) =>
						set(
							"allowed_booking_modes",
							e.target.value as ResolvedBookingPolicy["allowed_booking_modes"],
						)
					}
					className="w-full px-3 py-2 border border-border rounded-lg bg-background text-foreground text-sm"
					disabled={inputsDisabled}
				>
					<option value="both">Both (all-day and timed)</option>
					<option value="all_day_only">All-day only (desks)</option>
					<option value="timed_only">Timed only (meeting rooms)</option>
				</select>
			</div>

			{/* Duration limits — only meaningful for timed bookings */}
			{!isAllDayOnly && (
				<div className="grid grid-cols-2 gap-3">
					<div className="space-y-1.5">
						<label
							htmlFor="policy-min-duration"
							className="block text-sm font-medium text-foreground"
						>
							Minimum Duration
						</label>
						<p className="text-xs text-muted-foreground">Shortest booking (minutes)</p>
						<Input
							id="policy-min-duration"
							type="number"
							min={5}
							max={480}
							value={policy.min_duration_minutes}
							onChange={(e) => set("min_duration_minutes", Number.parseInt(e.target.value) || 15)}
							disabled={inputsDisabled}
						/>
					</div>
					<div className="space-y-1.5">
						<label
							htmlFor="policy-max-duration"
							className="block text-sm font-medium text-foreground"
						>
							Maximum Duration
						</label>
						<p className="text-xs text-muted-foreground">Longest booking (minutes)</p>
						<Input
							id="policy-max-duration"
							type="number"
							min={15}
							max={1440}
							value={policy.max_duration_minutes}
							onChange={(e) => set("max_duration_minutes", Number.parseInt(e.target.value) || 480)}
							disabled={inputsDisabled}
						/>
					</div>
				</div>
			)}

			{/* Booking window */}
			<div className="space-y-2">
				<label className="flex items-center gap-2 cursor-pointer">
					<input
						type="checkbox"
						checked={policy.booking_window_enabled}
						onChange={(e) => set("booking_window_enabled", e.target.checked)}
						disabled={inputsDisabled}
						className="w-4 h-4 rounded border-border text-primary-600 focus:ring-primary-500"
					/>
					<div>
						<span className="text-sm font-medium text-foreground">Restrict booking window</span>
						<p className="text-xs text-muted-foreground">
							Limit how far ahead users can book. Off = unrestricted.
						</p>
					</div>
				</label>

				{policy.booking_window_enabled && (
					<div className="pl-4 border-l-2 border-border space-y-1.5">
						<p className="text-xs text-muted-foreground">
							{policy.booking_window_days === 0
								? "Same-day bookings only"
								: `Users can book up to ${policy.booking_window_days} day${policy.booking_window_days !== 1 ? "s" : ""} in advance`}
						</p>
						<input
							id="policy-booking-window"
							type="range"
							min={0}
							max={31}
							step={1}
							value={policy.booking_window_days}
							onChange={(e) => set("booking_window_days", Number.parseInt(e.target.value))}
							disabled={inputsDisabled}
							className="w-full accent-primary-500"
							aria-label="Maximum advance booking days"
						/>
						<div className="text-sm text-foreground font-medium">
							{policy.booking_window_days === 0
								? "Same day"
								: `${policy.booking_window_days} day${policy.booking_window_days !== 1 ? "s" : ""}`}
						</div>
					</div>
				)}
			</div>

			{/* Check-in */}
			<div className="space-y-2">
				<label className="flex items-center gap-2 cursor-pointer">
					<input
						type="checkbox"
						checked={policy.check_in_required}
						onChange={(e) => set("check_in_required", e.target.checked)}
						disabled={inputsDisabled}
						className="w-4 h-4 rounded border-border text-primary-600 focus:ring-primary-500"
					/>
					<div>
						<span className="text-sm font-medium text-foreground">Check-in Required</span>
						<p className="text-xs text-muted-foreground">
							Users confirm they're actually using their booking.
						</p>
					</div>
				</label>

				{policy.check_in_required && (
					<div className="pl-4 border-l-2 border-border space-y-4">
						<div className="space-y-1.5">
							<label
								htmlFor="policy-check-in-window"
								className="block text-sm font-medium text-foreground"
							>
								Check-in Window
							</label>
							<p className="text-xs text-muted-foreground">
								How early before the reservation start users can check in
							</p>
							<input
								id="policy-check-in-window"
								type="range"
								min={5}
								max={180}
								step={5}
								value={policy.check_in_window_minutes}
								onChange={(e) => set("check_in_window_minutes", Number.parseInt(e.target.value))}
								disabled={inputsDisabled}
								className="w-full accent-primary-500"
							/>
							<div className="text-sm text-foreground font-medium">
								{formatMinutes(policy.check_in_window_minutes)}
							</div>
						</div>

						{/* Auto-release is its own choice — check-in can be attendance-only */}
						<label className="flex items-center gap-2 cursor-pointer">
							<input
								type="checkbox"
								checked={policy.auto_release_enabled}
								onChange={(e) => set("auto_release_enabled", e.target.checked)}
								disabled={inputsDisabled}
								className="w-4 h-4 rounded border-border text-primary-600 focus:ring-primary-500"
							/>
							<div>
								<span className="text-sm font-medium text-foreground">Auto-release no-shows</span>
								<p className="text-xs text-muted-foreground">Free the space if nobody checks in</p>
							</div>
						</label>

						{policy.auto_release_enabled && (
							<div className="pl-4 border-l-2 border-border space-y-1.5">
								<label
									htmlFor="policy-auto-release"
									className="block text-sm font-medium text-foreground"
								>
									Auto-release after
								</label>
								<p className="text-xs text-muted-foreground">
									Minutes past the start time before the reservation is released
								</p>
								<input
									id="policy-auto-release"
									type="range"
									min={5}
									max={120}
									step={5}
									value={policy.auto_release_minutes}
									onChange={(e) => set("auto_release_minutes", Number.parseInt(e.target.value))}
									disabled={inputsDisabled}
									className="w-full accent-primary-500"
								/>
								<div className="text-sm text-foreground font-medium">
									{formatMinutes(policy.auto_release_minutes)}
								</div>
							</div>
						)}
					</div>
				)}
			</div>
		</div>
	);
}

// Format minutes as human-readable string (e.g., "1 hour", "1h 30m")
function formatMinutes(minutes: number): string {
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	const mins = minutes % 60;
	if (mins === 0) return `${hours} hour${hours !== 1 ? "s" : ""}`;
	return `${hours}h ${mins}m`;
}
