import { Button, ConfirmModal, Spinner } from "@/components";
import { qrCodesApi } from "@/lib/api";
import { svgToPng } from "@/lib/image";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";

interface SpaceQRCodeTabProps {
	spaceId: string;
}

/**
 * SpaceQRCodeTab - Shows the QR code for a space with copy/download/regenerate actions.
 *
 * Displayed inside MapsSpaceDetailPanel as a tab. Fetches the QR code SVG
 * from the API and provides actions to copy the check-in link, download
 * the QR code as PNG or SVG, and regenerate the code (invalidating the old one).
 */
export function SpaceQRCodeTab({ spaceId }: SpaceQRCodeTabProps) {
	const queryClient = useQueryClient();
	const [showRegenerateConfirm, setShowRegenerateConfirm] = useState(false);

	const {
		data: qrData,
		isLoading,
		isError,
	} = useQuery({
		queryKey: ["qr-code", spaceId],
		queryFn: () => qrCodesApi.getForSpace(spaceId),
		enabled: !!spaceId,
	});

	const regenerateMutation = useMutation({
		mutationFn: () => qrCodesApi.regenerate(spaceId),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["qr-code", spaceId] });
			toast.success("QR code regenerated successfully");
			setShowRegenerateConfirm(false);
		},
		onError: () => {
			toast.error("Failed to regenerate QR code");
		},
	});

	const handleCopyLink = async () => {
		if (!qrData?.checkInUrl) return;
		try {
			await navigator.clipboard.writeText(qrData.checkInUrl);
			toast.success("Check-in link copied to clipboard");
		} catch {
			toast.error("Failed to copy link");
		}
	};

	const handleDownloadSvg = () => {
		if (!qrData?.svgData) return;
		// Prefer the print variant (QR + label + short code baked in)
		const blob = new Blob([qrData.svgDownloadData ?? qrData.svgData], { type: "image/svg+xml" });
		const url = URL.createObjectURL(blob);
		const link = document.createElement("a");
		link.href = url;
		link.download = `qr-${qrData.shortCode}.svg`;
		document.body.appendChild(link);
		link.click();
		document.body.removeChild(link);
		URL.revokeObjectURL(url);
	};

	const handleDownloadPng = async () => {
		if (!qrData?.svgData) return;
		try {
			const blob = await svgToPng(qrData.svgDownloadData ?? qrData.svgData);
			const url = URL.createObjectURL(blob);
			const link = document.createElement("a");
			link.href = url;
			link.download = `qr-${qrData.shortCode}.png`;
			document.body.appendChild(link);
			link.click();
			document.body.removeChild(link);
			URL.revokeObjectURL(url);
		} catch {
			toast.error("Failed to download PNG");
		}
	};

	if (isLoading) {
		return (
			<div className="flex items-center justify-center py-12">
				<Spinner size="sm" />
			</div>
		);
	}

	if (isError || !qrData) {
		return (
			<div className="px-4 py-8 text-center text-sm text-muted-foreground">
				Failed to load QR code. Please try again.
			</div>
		);
	}

	return (
		<div className="px-4 py-4 space-y-5">
			{/* QR Code Preview */}
			<div className="flex flex-col items-center gap-3">
				<div
					className="w-48 h-48 bg-white rounded-xl border border-border p-3 flex items-center justify-center"
					// biome-ignore lint/security/noDangerouslySetInnerHtml: SVG data from trusted API
					dangerouslySetInnerHTML={{ __html: qrData.svgData }}
				/>

				{/* Short Code */}
				<div className="bg-card border border-border rounded-xl px-4 py-2">
					<span className="text-xs text-muted-foreground block text-center mb-1">Short Code</span>
					<span className="text-lg font-mono font-semibold text-foreground tracking-wider block text-center">
						{qrData.shortCode}
					</span>
				</div>
			</div>

			{/* Actions */}
			<div className="space-y-2">
				<Button type="button" variant="secondary" className="w-full" onClick={handleCopyLink}>
					<svg
						className="w-4 h-4 mr-2"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth={2}
							d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"
						/>
					</svg>
					Copy Link
				</Button>

				<div className="flex gap-2">
					<Button type="button" variant="secondary" className="flex-1" onClick={handleDownloadPng}>
						<svg
							className="w-4 h-4 mr-2"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							aria-hidden="true"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
							/>
						</svg>
						PNG
					</Button>
					<Button type="button" variant="secondary" className="flex-1" onClick={handleDownloadSvg}>
						<svg
							className="w-4 h-4 mr-2"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							aria-hidden="true"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-4l-4 4m0 0l-4-4m4 4V4"
							/>
						</svg>
						SVG
					</Button>
				</div>

				<Button
					type="button"
					variant="secondary"
					className="w-full text-orange-600"
					onClick={() => setShowRegenerateConfirm(true)}
				>
					<svg
						className="w-4 h-4 mr-2"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth={2}
							d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
						/>
					</svg>
					Regenerate QR Code
				</Button>
			</div>

			{/* Regenerate Confirmation Modal */}
			<ConfirmModal
				isOpen={showRegenerateConfirm}
				onClose={() => setShowRegenerateConfirm(false)}
				onConfirm={() => regenerateMutation.mutate()}
				title="Regenerate QR Code"
				message="This will invalidate the old QR code. Any printed or shared copies of the current code will stop working. Continue?"
				confirmLabel="Regenerate"
				cancelLabel="Cancel"
				variant="warning"
				isLoading={regenerateMutation.isPending}
			/>
		</div>
	);
}
