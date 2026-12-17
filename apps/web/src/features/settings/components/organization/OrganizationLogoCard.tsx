import { Button, Card, CardContent, CardHeader, CardTitle, ImageCropModal } from "@/components";
import { useThemeContext } from "@/components/providers/ThemeProvider";
import { settingsApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Plus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const MAX_LOGO_SIZE = 2 * 1024 * 1024;
const ACCEPTED_LOGO_TYPES = ["image/png", "image/jpeg", "image/webp"];
const DEFAULT_LOGO_SRC = "/logo/org_icon_default.png";

export function OrganizationLogoCard() {
	const { logoUrl, refreshBranding } = useThemeContext();
	const [previewUrl, setPreviewUrl] = useState<string | null>(null);
	const [cropSrc, setCropSrc] = useState<string | null>(null);
	const [isDragging, setIsDragging] = useState(false);
	const [isUploading, setIsUploading] = useState(false);
	const [isRemoving, setIsRemoving] = useState(false);
	const fileInputRef = useRef<HTMLInputElement>(null);

	useEffect(() => {
		return () => {
			if (previewUrl) URL.revokeObjectURL(previewUrl);
		};
	}, [previewUrl]);

	const displaySrc = previewUrl ?? logoUrl ?? DEFAULT_LOGO_SRC;
	const hasLogo = Boolean(logoUrl);

	function openCropperFor(file: File) {
		if (!ACCEPTED_LOGO_TYPES.includes(file.type)) {
			toast.error("Logo must be PNG, JPEG, or WebP");
			return;
		}
		if (file.size > MAX_LOGO_SIZE) {
			toast.error("Logo must be under 2MB");
			return;
		}
		const reader = new FileReader();
		reader.onload = () => setCropSrc(reader.result as string);
		reader.readAsDataURL(file);
	}

	async function handleCropComplete(croppedFile: File) {
		if (previewUrl) URL.revokeObjectURL(previewUrl);
		const localPreview = URL.createObjectURL(croppedFile);
		setPreviewUrl(localPreview);
		setCropSrc(null);

		setIsUploading(true);
		try {
			await settingsApi.uploadLogo(croppedFile);
			await refreshBranding();
			toast.success("Logo uploaded");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Failed to upload logo");
			URL.revokeObjectURL(localPreview);
			setPreviewUrl(null);
		} finally {
			setIsUploading(false);
		}
	}

	function handleDrop(e: React.DragEvent) {
		e.preventDefault();
		setIsDragging(false);
		const file = e.dataTransfer.files?.[0];
		if (file) openCropperFor(file);
	}

	async function handleRemove() {
		setIsRemoving(true);
		try {
			await settingsApi.deleteLogo();
			if (previewUrl) URL.revokeObjectURL(previewUrl);
			setPreviewUrl(null);
			await refreshBranding();
			toast.success("Logo removed");
		} catch (err) {
			toast.error(err instanceof Error ? err.message : "Failed to remove logo");
		} finally {
			setIsRemoving(false);
		}
	}

	return (
		<Card className="h-full flex flex-col">
			<CardHeader>
				<CardTitle>Organization Logo</CardTitle>
			</CardHeader>
			<CardContent className="flex-1 flex flex-col">
				<div className="flex flex-col items-center gap-3">
					<button
						type="button"
						onClick={() => fileInputRef.current?.click()}
						onDragOver={(e) => {
							e.preventDefault();
							setIsDragging(true);
						}}
						onDragLeave={() => setIsDragging(false)}
						onDrop={handleDrop}
						disabled={isUploading}
						className={cn(
							"group relative flex h-32 w-32 cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-border bg-background transition-colors",
							"hover:border-brand-pop/60",
							isDragging && "border-brand-pop bg-brand-pop/5",
							isUploading && "opacity-60 cursor-wait",
						)}
						aria-label="Upload organization logo"
					>
						<img
							src={displaySrc}
							alt=""
							className="h-full w-full object-contain transition-opacity group-hover:opacity-40"
						/>
						<div className="absolute inset-0 flex items-center justify-center opacity-0 transition-opacity group-hover:opacity-100">
							<div className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-pop text-pop-contrast shadow-sm">
								<Plus className="h-5 w-5" aria-hidden="true" />
							</div>
						</div>
					</button>
					<p className="text-xs text-muted-foreground text-center">
						Square, max 2MB. PNG/JPEG/WebP.
					</p>
					<input
						ref={fileInputRef}
						type="file"
						accept={ACCEPTED_LOGO_TYPES.join(",")}
						className="hidden"
						onChange={(e) => {
							const file = e.target.files?.[0];
							if (file) openCropperFor(file);
							e.target.value = "";
						}}
					/>
				</div>

				<div className="mt-auto flex justify-end pt-4">
					{hasLogo && (
						<Button
							type="button"
							variant="secondary"
							onClick={handleRemove}
							isLoading={isRemoving}
							disabled={isRemoving || isUploading}
						>
							Remove
						</Button>
					)}
				</div>
			</CardContent>

			{cropSrc && (
				<ImageCropModal
					isOpen
					onClose={() => setCropSrc(null)}
					imageSrc={cropSrc}
					aspect={1}
					cropShape="rect"
					onCropComplete={handleCropComplete}
				/>
			)}
		</Card>
	);
}
