import { Button } from "@/components/ui/Button";
import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { CheckInLayout } from "./components/CheckInLayout";

/**
 * Success page at `/checkin/success`.
 * Shows a green checkmark, the space name, and a countdown before redirecting.
 */
export function CheckInSuccessPage() {
	const navigate = useNavigate();
	const location = useLocation();
	const spaceName = (location.state as { spaceName?: string })?.spaceName ?? "";

	const [countdown, setCountdown] = useState(3);
	const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(() => {
		if (countdown <= 0) {
			navigate("/checkin", { replace: true });
			return;
		}

		timerRef.current = setTimeout(() => {
			setCountdown((prev) => prev - 1);
		}, 1000);

		return () => {
			if (timerRef.current) {
				clearTimeout(timerRef.current);
				timerRef.current = null;
			}
		};
	}, [countdown, navigate]);

	// Cleanup on unmount
	useEffect(() => {
		return () => {
			if (timerRef.current) {
				clearTimeout(timerRef.current);
				timerRef.current = null;
			}
		};
	}, []);

	return (
		<CheckInLayout>
			<div className="flex flex-col items-center justify-center flex-1 space-y-8">
				{/* Success icon */}
				<div className="w-24 h-24 rounded-full bg-green-50 flex items-center justify-center">
					<svg
						className="w-14 h-14 text-green-500"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						strokeWidth={2}
						aria-hidden="true"
					>
						<path strokeLinecap="round" strokeLinejoin="round" d="m4.5 12.75 6 6 9-13.5" />
					</svg>
				</div>

				{/* Success message */}
				<div className="text-center space-y-2">
					<h1 className="text-2xl font-semibold text-foreground">Checked In!</h1>
					{spaceName && <p className="text-sm text-muted-foreground">{spaceName}</p>}
				</div>

				{/* Countdown */}
				<p className="text-sm text-muted-foreground">Redirecting in {countdown}...</p>

				{/* Manual done button */}
				<Button
					size="lg"
					variant="outline"
					className="w-full"
					onClick={() => navigate("/checkin", { replace: true })}
				>
					Done
				</Button>
			</div>
		</CheckInLayout>
	);
}
