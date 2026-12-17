import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ApiError } from "@/lib/api";
import { useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { CheckInLayout } from "./components/CheckInLayout";
import { useShortCodeLookup } from "./hooks/useQRCheckIn";

const SHORT_CODE_PATTERN = /^[0-9A-F]{8}$/i;

/**
 * Manual code entry page at `/checkin/manual`.
 * Accepts the printed 8-character short code or a full QR URL.
 */
export function CheckInManualPage() {
	const navigate = useNavigate();
	const [code, setCode] = useState("");
	const [error, setError] = useState("");
	const inputRef = useRef<HTMLInputElement>(null);
	const shortCodeLookup = useShortCodeLookup();

	function handleSubmit(e: React.FormEvent) {
		e.preventDefault();
		setError("");

		const trimmed = code.trim();
		if (!trimmed) {
			setError("Please enter a code or URL.");
			return;
		}

		// Try to extract token from a pasted QR URL
		if (trimmed.includes("/checkin/scan/")) {
			try {
				const url = new URL(trimmed);
				const segments = url.pathname.split("/").filter(Boolean);
				const scanIndex = segments.indexOf("scan");
				if (scanIndex >= 0 && scanIndex < segments.length - 1) {
					const token = segments[scanIndex + 1];
					if (token) {
						navigate(`/checkin/scan/${token}`);
						return;
					}
				}
			} catch {
				// URL parsing failed — fall through
			}
		}

		// The printed 8-character short code → resolve to a token server-side
		if (SHORT_CODE_PATTERN.test(trimmed)) {
			shortCodeLookup.mutate(trimmed, {
				onSuccess: (data) => {
					if (data.valid && data.token) {
						navigate(`/checkin/scan/${data.token}`);
					} else {
						setError("Invalid code. Please check and try again.");
					}
				},
				onError: (err) => {
					setError(
						err instanceof ApiError ? err.message : "Invalid code. Please check and try again.",
					);
				},
			});
			return;
		}

		setError(
			"Could not find a valid check-in code. Please scan the QR code or enter the 8-character code printed below it.",
		);
	}

	return (
		<CheckInLayout>
			<div className="flex flex-col items-center justify-center flex-1 space-y-8">
				<div className="text-center space-y-2">
					<h1 className="text-xl font-semibold text-foreground">Enter Code</h1>
					<p className="text-sm text-muted-foreground">
						Enter the check-in code or paste the full QR code URL.
					</p>
				</div>

				<form onSubmit={handleSubmit} className="w-full space-y-4">
					<Input
						ref={inputRef}
						id="checkin-code"
						label="Check-in code"
						placeholder="Paste URL or enter code"
						value={code}
						onChange={(e) => {
							setCode(e.target.value);
							setError("");
						}}
						error={error}
						autoFocus
						autoComplete="off"
						autoCapitalize="characters"
						spellCheck={false}
						className="font-mono text-center text-lg tracking-widest"
					/>

					<Button
						type="submit"
						size="lg"
						variant="primary"
						className="w-full"
						disabled={!code.trim()}
						isLoading={shortCodeLookup.isPending}
					>
						Verify
					</Button>
				</form>

				<p className="text-xs text-muted-foreground text-center">
					The code is printed below the QR code on the desk or room sign.
				</p>

				<button
					type="button"
					className="text-sm text-muted-foreground hover:text-foreground underline underline-offset-4 transition-colors cursor-pointer"
					onClick={() => navigate("/checkin")}
				>
					Back
				</button>
			</div>
		</CheckInLayout>
	);
}
