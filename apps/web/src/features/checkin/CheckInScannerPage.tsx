import { useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { CheckInLayout } from "./components/CheckInLayout";

/**
 * Camera QR scanner page at `/checkin/scanner`.
 * Uses html5-qrcode for camera-based scanning.
 */
export function CheckInScannerPage() {
	const navigate = useNavigate();
	const scannerInitRef = useRef(false);
	const scannerRef = useRef<import("html5-qrcode").Html5QrcodeScanner | null>(null);
	const cleanupTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

	useEffect(() => {
		// Prevent double-init in React strict mode
		if (scannerInitRef.current) return;
		scannerInitRef.current = true;

		let mounted = true;

		async function initScanner() {
			const { Html5QrcodeScanner } = await import("html5-qrcode");

			if (!mounted) return;

			const scanner = new Html5QrcodeScanner(
				"qr-reader",
				{
					fps: 10,
					qrbox: { width: 280, height: 280 },
				},
				/* verbose= */ false,
			);

			scannerRef.current = scanner;

			scanner.render(
				(decodedText: string) => {
					// Extract token from URL or use raw text
					const token = extractTokenFromUrl(decodedText);
					if (token && mounted) {
						// Stop scanner before navigating
						scanner.clear().catch(() => {
							// Ignore cleanup errors
						});
						navigate(`/checkin/scan/${token}`, { replace: true });
					}
				},
				(_errorMessage: string) => {
					// Scan errors are expected (no QR code in frame) — ignore
				},
			);
		}

		initScanner();

		return () => {
			mounted = false;
			// Delay cleanup to avoid race with strict mode remount
			cleanupTimeoutRef.current = setTimeout(() => {
				if (scannerRef.current) {
					scannerRef.current.clear().catch(() => {
						// Ignore cleanup errors
					});
					scannerRef.current = null;
				}
			}, 100);
		};
	}, [navigate]);

	// Cleanup timeout on unmount
	useEffect(() => {
		return () => {
			if (cleanupTimeoutRef.current) {
				clearTimeout(cleanupTimeoutRef.current);
				cleanupTimeoutRef.current = null;
			}
		};
	}, []);

	return (
		<CheckInLayout>
			<div className="flex flex-col items-center flex-1 space-y-6">
				<div className="text-center space-y-2">
					<h1 className="text-xl font-semibold text-foreground">Scan QR Code</h1>
					<p className="text-sm text-muted-foreground">
						Point your camera at the QR code on the desk or room sign.
					</p>
				</div>

				{/* Scanner container */}
				<div id="qr-reader" className="w-full rounded-2xl overflow-hidden" />

				{/* Manual entry link */}
				<button
					type="button"
					className="text-sm text-muted-foreground hover:text-foreground underline underline-offset-4 transition-colors cursor-pointer"
					onClick={() => navigate("/checkin/manual")}
				>
					Enter code manually instead
				</button>
			</div>
		</CheckInLayout>
	);
}

/**
 * Extract the QR token from a scanned URL.
 * If the URL contains `/checkin/scan/`, extract the last path segment.
 * Otherwise, return the raw text as the token.
 */
function extractTokenFromUrl(text: string): string | null {
	try {
		// Check if it's a URL with the expected path
		if (text.includes("/checkin/scan/")) {
			const url = new URL(text);
			const segments = url.pathname.split("/").filter(Boolean);
			const scanIndex = segments.indexOf("scan");
			if (scanIndex >= 0 && scanIndex < segments.length - 1) {
				return segments[scanIndex + 1] ?? null;
			}
		}

		// If it looks like a URL but doesn't match our pattern, skip it
		if (text.startsWith("http://") || text.startsWith("https://")) {
			return null;
		}

		// Raw token text (e.g., from a direct QR code)
		if (text.length > 0) {
			return text;
		}
	} catch {
		// URL parsing failed — try using the raw text
		if (text.length > 0) {
			return text;
		}
	}
	return null;
}
