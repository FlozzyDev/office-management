import type { Reservation } from "@/lib/api";
import { TimerReset } from "lucide-react";
import { useEffect, useState } from "react";

/**
 * AutoReleaseCountdown — amber notice shown while a space's CURRENT
 * reservation is awaiting check-in with auto-release armed. Counts down to
 * `auto_release_at`; once past it, the auto-release job (runs every 2 min)
 * will free the space, so the copy switches to "any moment now".
 *
 * Renders nothing unless the reservation is pending check-in AND carries an
 * auto_release_at (only stamped when the policy has auto-release enabled).
 */
export function AutoReleaseCountdown({ reservation }: { reservation: Reservation | null }) {
	// Re-render every 30s so the countdown stays honest while the panel sits open
	const [now, setNow] = useState(() => Date.now());
	useEffect(() => {
		const interval = setInterval(() => setNow(Date.now()), 30_000);
		return () => clearInterval(interval);
	}, []);

	if (!reservation) return null;
	if (reservation.check_in_status !== "pending") return null;
	if (!reservation.auto_release_at) return null;

	const releaseMs = new Date(reservation.auto_release_at).getTime();
	const minutesLeft = Math.ceil((releaseMs - now) / 60_000);

	return (
		<div className="flex items-center gap-2.5 rounded-xl border border-orange-200 bg-orange-50 px-3 py-2.5">
			<TimerReset className="w-4 h-4 shrink-0 text-orange-600" aria-hidden="true" />
			<div className="min-w-0 text-sm">
				<p className="font-medium text-orange-800">Awaiting check-in</p>
				<p className="text-xs text-orange-700">
					{minutesLeft > 1
						? `Auto-releases in ${formatCountdown(minutesLeft)} if nobody checks in`
						: "Auto-releases any moment now"}
				</p>
			</div>
		</div>
	);
}

function formatCountdown(minutes: number): string {
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	const mins = minutes % 60;
	if (mins === 0) return `${hours} hour${hours !== 1 ? "s" : ""}`;
	return `${hours}h ${mins}m`;
}
