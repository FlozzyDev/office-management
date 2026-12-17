import { useSpaceTypes } from "@/hooks/useSpaceTypes";
import { type User, usersApi } from "@/lib/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

/** Preset per-day limits offered in the dropdown (plus Unlimited / Not allowed) */
const LIMIT_OPTIONS = [1, 2, 3, 4, 5, 10];

/**
 * BookingLimitsSection — per-user booking allowances ("currency" model).
 *
 * One row per bookable space type: Unlimited (the default — no data stored),
 * Not allowed (0), or a per-day cap. Charged to this user as ORGANIZER, so
 * delegate bookings made FOR them still count. Saves immediately on change.
 */
export function BookingLimitsSection({ user }: { user: User }) {
	const queryClient = useQueryClient();
	const { spaceTypes } = useSpaceTypes();
	const bookableTypes = spaceTypes.filter((t) => t.category !== "aoi");

	const mutation = useMutation({
		mutationFn: (allowances: Record<string, number>) =>
			usersApi.update(user._id, { booking_allowances: allowances }),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			queryClient.invalidateQueries({ queryKey: ["user", user._id] });
			toast.success("Booking limits updated");
		},
		onError: (error: Error) => {
			toast.error(error.message || "Failed to update booking limits");
		},
	});

	const handleChange = (spaceTypeId: string, value: string) => {
		const current = user.booking_allowances ?? {};
		if (value === "unlimited") {
			// Unlimited = no entry at all (the default state stores no data)
			const { [spaceTypeId]: _removed, ...rest } = current;
			mutation.mutate(rest);
		} else {
			mutation.mutate({ ...current, [spaceTypeId]: Number.parseInt(value, 10) });
		}
	};

	if (bookableTypes.length === 0) return null;

	return (
		<div className="border-t border-border pt-4">
			<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
				Booking Limits
			</h3>
			<p className="text-xs text-muted-foreground mb-3">
				How many active reservations this user can hold per day, per space type. Everyone is
				unlimited unless restricted here.
			</p>
			<div className="space-y-2">
				{bookableTypes.map((spaceType) => {
					const allowance = user.booking_allowances?.[spaceType._id];
					const value = allowance === undefined ? "unlimited" : String(allowance);
					return (
						<div key={spaceType._id} className="flex items-center justify-between gap-3">
							<label
								htmlFor={`booking-limit-${spaceType._id}`}
								className="text-sm text-foreground min-w-0 truncate"
							>
								{spaceType.name}
							</label>
							<select
								id={`booking-limit-${spaceType._id}`}
								value={value}
								onChange={(e) => handleChange(spaceType._id, e.target.value)}
								disabled={mutation.isPending}
								className="px-2 py-1.5 border border-border rounded-lg bg-background text-foreground text-sm"
							>
								<option value="unlimited">Unlimited</option>
								<option value="0">Not allowed</option>
								{LIMIT_OPTIONS.map((n) => (
									<option key={n} value={String(n)}>
										{n} per day
									</option>
								))}
							</select>
						</div>
					);
				})}
			</div>
		</div>
	);
}
