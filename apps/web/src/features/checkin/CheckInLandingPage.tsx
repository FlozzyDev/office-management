import { Button } from "@/components/ui/Button";
import { useNavigate } from "react-router-dom";
import { CheckInLayout } from "./components";

/**
 * Landing page for QR check-in at `/checkin`.
 * Offers two entry points: camera scanner or manual code entry.
 */
export function CheckInLandingPage() {
	const navigate = useNavigate();

	return (
		<CheckInLayout>
			<div className="flex flex-col items-center justify-center flex-1 space-y-8">
				{/* Heading */}
				<div className="text-center space-y-2">
					<h1 className="text-2xl font-semibold text-foreground">Check In</h1>
					<p className="text-sm text-muted-foreground">
						Scan a QR code or enter a code manually to check in to your space.
					</p>
				</div>

				{/* QR icon */}
				<div className="w-24 h-24 rounded-2xl bg-pop-50 flex items-center justify-center">
					<svg
						className="w-12 h-12 text-pop-600"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						strokeWidth={1.5}
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							d="M3.75 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0 1 3.75 9.375v-4.5ZM3.75 14.625c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5a1.125 1.125 0 0 1-1.125-1.125v-4.5ZM13.5 4.875c0-.621.504-1.125 1.125-1.125h4.5c.621 0 1.125.504 1.125 1.125v4.5c0 .621-.504 1.125-1.125 1.125h-4.5A1.125 1.125 0 0 1 13.5 9.375v-4.5Z"
						/>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							d="M6.75 6.75h.75v.75h-.75v-.75ZM6.75 16.5h.75v.75h-.75v-.75ZM16.5 6.75h.75v.75h-.75v-.75ZM13.5 13.5h.75v.75h-.75v-.75ZM13.5 19.5h.75v.75h-.75v-.75ZM19.5 13.5h.75v.75h-.75v-.75ZM19.5 19.5h.75v.75h-.75v-.75ZM16.5 16.5h.75v.75h-.75v-.75Z"
						/>
					</svg>
				</div>

				{/* Actions */}
				<div className="w-full space-y-3">
					<Button
						size="lg"
						variant="primary"
						className="w-full"
						onClick={() => navigate("/checkin/scanner")}
					>
						Scan QR Code
					</Button>
					<Button
						size="lg"
						variant="outline"
						className="w-full"
						onClick={() => navigate("/checkin/manual")}
					>
						Enter Code Manually
					</Button>
				</div>
			</div>
		</CheckInLayout>
	);
}
