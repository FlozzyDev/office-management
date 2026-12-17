import { Button } from "@/components/ui/Button";
import { formatTimeRange } from "@/lib/time-format";
import { useEffect, useState } from "react";
import type { QRCheckInSpaceInfo, QRReservationSummary } from "../hooks/useQRCheckIn";

interface CheckInStateCardProps {
	variant: "too_early" | "too_late" | "already_checked_in";
	spaceInfo?: QRCheckInSpaceInfo;
	reservation?: QRReservationSummary;
	/** ISO time the check-in window opens (too_early only) */
	checkInOpensAt?: string;
	/** Re-fires the check-in attempt (too_early: enabled once the window opens) */
	onCheckIn?: () => void;
	onBack?: () => void;
	onDone?: () => void;
}

function formatClockTime(iso: string): string {
	return new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function minutesUntil(iso: string, now: number): number {
	return Math.max(0, Math.ceil((new Date(iso).getTime() - now) / 60000));
}

/**
 * Distinct check-in outcome states for the QR scan flow — a reservation WAS
 * matched, but check-in itself can't complete (yet / anymore / again).
 * Replaces the generic "Check-In Failed" card for these known outcomes.
 */
export function CheckInStateCard({
	variant,
	spaceInfo,
	reservation,
	checkInOpensAt,
	onCheckIn,
	onBack,
	onDone,
}: CheckInStateCardProps) {
	// Tick every second while waiting for the window to open, so the button
	// enables itself the moment check-in becomes available.
	const [now, setNow] = useState(() => Date.now());
	const waiting =
		variant === "too_early" && !!checkInOpensAt && new Date(checkInOpensAt).getTime() > now;

	useEffect(() => {
		if (!waiting) return;
		const timer = setInterval(() => setNow(Date.now()), 1000);
		return () => clearInterval(timer);
	}, [waiting]);

	const reservationLine = reservation ? (
		<div className="bg-muted/50 rounded-xl px-4 py-3 space-y-0.5">
			{reservation.title && (
				<p className="font-medium text-foreground text-sm">{reservation.title}</p>
			)}
			<p className="text-sm text-muted-foreground">
				{formatTimeRange(reservation.startTime, reservation.endTime)}
			</p>
			{spaceInfo && (
				<p className="text-xs text-muted-foreground">
					{spaceInfo.spaceName} · {spaceInfo.floorName}
				</p>
			)}
		</div>
	) : null;

	if (variant === "too_early") {
		const opensLabel = checkInOpensAt ? formatClockTime(checkInOpensAt) : null;
		const minsLeft = checkInOpensAt ? minutesUntil(checkInOpensAt, now) : null;

		return (
			<div className="w-full bg-card border border-border rounded-2xl p-6 text-center space-y-6">
				<div className="w-16 h-16 mx-auto rounded-full bg-orange-50 flex items-center justify-center">
					<svg
						className="w-8 h-8 text-orange-500"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						strokeWidth={1.5}
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							d="M12 6v6h4.5m4.5 0a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
						/>
					</svg>
				</div>

				<div className="space-y-2">
					<h2 className="text-lg font-semibold text-foreground">You're a little early</h2>
					<p className="text-sm text-muted-foreground">
						{opensLabel
							? `Check-in opens at ${opensLabel}${minsLeft ? ` (in ${minsLeft} min)` : ""}.`
							: "Check-in hasn't opened for this reservation yet."}
					</p>
				</div>

				{reservationLine}

				<div className="space-y-3">
					{onCheckIn && (
						<Button
							size="lg"
							variant="primary"
							className="w-full"
							disabled={waiting}
							onClick={onCheckIn}
						>
							{waiting && opensLabel ? `Check-in opens at ${opensLabel}` : "Check In"}
						</Button>
					)}
					{onBack && (
						<Button size="lg" variant="ghost" className="w-full" onClick={onBack}>
							Go Back
						</Button>
					)}
				</div>
			</div>
		);
	}

	if (variant === "too_late") {
		return (
			<div className="w-full bg-card border border-border rounded-2xl p-6 text-center space-y-6">
				<div className="w-16 h-16 mx-auto rounded-full bg-gray-100 flex items-center justify-center">
					<svg
						className="w-8 h-8 text-gray-500"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						strokeWidth={1.5}
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							d="M12 6v6l2.5 2.5M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"
						/>
					</svg>
				</div>

				<div className="space-y-2">
					<h2 className="text-lg font-semibold text-foreground">This reservation has ended</h2>
					<p className="text-sm text-muted-foreground">
						The check-in window closed when the reservation ended.
					</p>
				</div>

				{reservationLine}

				{onBack && (
					<Button size="lg" variant="outline" className="w-full" onClick={onBack}>
						Go Back
					</Button>
				)}
			</div>
		);
	}

	// already_checked_in
	return (
		<div className="w-full bg-card border border-border rounded-2xl p-6 text-center space-y-6">
			<div className="w-16 h-16 mx-auto rounded-full bg-pop-50 flex items-center justify-center">
				<svg
					className="w-8 h-8 text-pop-600"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					strokeWidth={1.5}
					aria-hidden="true"
				>
					<path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
				</svg>
			</div>

			<div className="space-y-2">
				<h2 className="text-lg font-semibold text-foreground">You're already checked in</h2>
				<p className="text-sm text-muted-foreground">
					{spaceInfo ? `You're all set at ${spaceInfo.spaceName}.` : "You're all set."}
				</p>
			</div>

			{reservationLine}

			{onDone && (
				<Button size="lg" variant="primary" className="w-full" onClick={onDone}>
					Done
				</Button>
			)}
		</div>
	);
}
