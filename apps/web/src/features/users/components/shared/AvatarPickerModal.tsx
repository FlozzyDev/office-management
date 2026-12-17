import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Loader2, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button, Card } from "@/components";
import { ImageCropModal } from "@/components";
import { profileApi, usersApi } from "@/lib/api";
import type { CurrentUser, UserAvatar as UserAvatarType } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { AvatarUploadDropzone } from "./AvatarUploadDropzone";
import { DefaultAvatarGallery } from "./DefaultAvatarGallery";
import { UserAvatar } from "./UserAvatar";

interface AvatarPickerModalProps {
	isOpen: boolean;
	onClose: () => void;
	userId: string;
	userName: string;
	userEmail: string;
	currentAvatar?: UserAvatarType | null;
	/** Use self-service endpoints (/api/me/avatar*) when true, admin endpoints otherwise. */
	selfService?: boolean;
	/** Shape of the header preview avatar + crop mask. Default: "circle". */
	shape?: "circle" | "square";
}

/**
 * Modal that lets a user (or admin acting on a user) change their avatar.
 *
 * Three sections, top-to-bottom:
 *   1. Upload your own (drop zone → crop modal → custom WebP in R2)
 *   2. Pick a default (5×4 gallery of built-in avatars → preset)
 *   3. Reset to initials (only shown if a non-generated avatar is set)
 */
export function AvatarPickerModal({
	isOpen,
	onClose,
	userId,
	userName,
	userEmail,
	currentAvatar,
	selfService = false,
	shape = "circle",
}: AvatarPickerModalProps) {
	const queryClient = useQueryClient();
	const [cropSrc, setCropSrc] = useState<string | null>(null);

	// Lock body scroll while open
	useEffect(() => {
		if (!isOpen) return;
		const original = document.body.style.overflow;
		document.body.style.overflow = "hidden";
		return () => {
			document.body.style.overflow = original;
		};
	}, [isOpen]);

	const invalidateQueries = useCallback(() => {
		queryClient.invalidateQueries({ queryKey: ["user", userId] });
		queryClient.invalidateQueries({ queryKey: ["users"] });
		if (selfService) {
			queryClient.invalidateQueries({ queryKey: ["profile"] });
		}
	}, [queryClient, userId, selfService]);

	const syncAuthStore = useCallback(
		(avatar: CurrentUser["avatar"] | null) => {
			if (!selfService) return;
			const currentUser = useAuthStore.getState().user;
			if (!currentUser) return;
			useAuthStore.getState().setUser({
				...currentUser,
				avatar,
				...(avatar === null ? { profilePicture: null } : {}),
			});
		},
		[selfService],
	);

	const uploadMutation = useMutation({
		mutationFn: (file: File) =>
			selfService ? profileApi.uploadAvatar(file) : usersApi.uploadAvatar(userId, file),
		onSuccess: (data) => {
			invalidateQueries();
			if (data?.avatar) syncAuthStore(data.avatar as CurrentUser["avatar"]);
			toast.success("Avatar updated");
			onClose();
		},
		onError: (error) => {
			toast.error(error instanceof Error ? error.message : "Failed to upload avatar");
		},
	});

	const presetMutation = useMutation({
		mutationFn: (presetId: string) =>
			selfService
				? profileApi.setAvatarPreset(presetId)
				: usersApi.setAvatarPreset(userId, presetId),
		onSuccess: (data) => {
			invalidateQueries();
			if (data?.avatar) syncAuthStore(data.avatar as CurrentUser["avatar"]);
			toast.success("Avatar updated");
			onClose();
		},
		onError: (error) => {
			toast.error(error instanceof Error ? error.message : "Failed to set avatar");
		},
	});

	const resetMutation = useMutation({
		mutationFn: () => (selfService ? profileApi.deleteAvatar() : usersApi.deleteAvatar(userId)),
		onSuccess: () => {
			invalidateQueries();
			syncAuthStore(null);
			toast.success("Avatar reset to default");
			onClose();
		},
		onError: () => toast.error("Failed to reset avatar"),
	});

	const isPending = uploadMutation.isPending || presetMutation.isPending || resetMutation.isPending;

	const handleFileSelected = useCallback((file: File) => {
		const reader = new FileReader();
		reader.onload = () => setCropSrc(reader.result as string);
		reader.readAsDataURL(file);
	}, []);

	const handleCropComplete = useCallback(
		async (croppedFile: File) => {
			setCropSrc(null);
			uploadMutation.mutate(croppedFile);
		},
		[uploadMutation],
	);

	const handleBackdropClick = (e: React.MouseEvent) => {
		if (e.target === e.currentTarget && !isPending) onClose();
	};

	if (!isOpen) return null;

	const hasNonGeneratedAvatar = currentAvatar?.type && currentAvatar.type !== "generated";
	const currentPresetId =
		currentAvatar?.type === "preset" ? (currentAvatar.presetId ?? null) : null;

	return (
		<>
			<div
				className="fixed inset-0 bg-black/50 flex items-start sm:items-center justify-center z-50 p-4 overflow-y-auto"
				onClick={handleBackdropClick}
				onKeyDown={(e) => {
					if (e.key === "Escape" && !isPending) onClose();
				}}
				aria-labelledby="avatar-picker-title"
			>
				<Card className="w-full max-w-md my-auto">
					{/* Header */}
					<div className="flex items-start gap-4 px-6 pt-5 pb-4 border-b border-gray-100">
						<UserAvatar
							name={userName}
							email={userEmail}
							avatar={currentAvatar}
							size="xl"
							shape={shape}
						/>
						<div className="flex-1 min-w-0">
							<h2 id="avatar-picker-title" className="text-lg font-semibold text-foreground">
								Choose a photo
							</h2>
							<p className="text-sm text-muted-foreground mt-0.5">
								Upload your own or pick from our cozy collection.
							</p>
						</div>
						<button
							type="button"
							onClick={onClose}
							disabled={isPending}
							aria-label="Close"
							className={cn(
								"flex items-center justify-center w-8 h-8 rounded-full text-muted-foreground transition-colors",
								"hover:bg-gray-50 hover:text-foreground",
								"disabled:opacity-50 disabled:cursor-not-allowed",
							)}
						>
							<X className="w-4 h-4" aria-hidden="true" />
						</button>
					</div>

					{/* Body */}
					<div className="px-6 py-5 space-y-5">
						{/* Upload */}
						<section>
							<h3 className="text-sm font-medium text-foreground mb-2">Upload your own</h3>
							<AvatarUploadDropzone onFileSelected={handleFileSelected} disabled={isPending} />
						</section>

						<div className="flex items-center gap-3">
							<div className="flex-1 h-px bg-gray-100" />
							<span className="text-xs text-muted-foreground uppercase tracking-wide">or</span>
							<div className="flex-1 h-px bg-gray-100" />
						</div>

						{/* Gallery */}
						<section>
							<h3 className="text-sm font-medium text-foreground mb-3">Pick a default</h3>
							<DefaultAvatarGallery
								selectedPresetId={currentPresetId}
								onSelect={(id) => {
									if (id === currentPresetId) {
										onClose();
										return;
									}
									presetMutation.mutate(id);
								}}
								disabled={isPending}
							/>
						</section>
					</div>

					{/* Footer */}
					<div className="flex items-center justify-between px-6 py-4 border-t border-gray-100">
						{hasNonGeneratedAvatar ? (
							<Button
								type="button"
								variant="ghost"
								size="sm"
								onClick={() => resetMutation.mutate()}
								disabled={isPending}
								className="text-red-600 hover:bg-red-50"
							>
								Reset to initials
							</Button>
						) : (
							<span />
						)}
						<div className="flex items-center gap-2">
							{isPending && (
								<Loader2
									className="w-4 h-4 text-muted-foreground animate-spin"
									aria-hidden="true"
								/>
							)}
							<Button
								type="button"
								variant="secondary"
								size="sm"
								onClick={onClose}
								disabled={isPending}
							>
								Done
							</Button>
						</div>
					</div>
				</Card>
			</div>

			{cropSrc && (
				<ImageCropModal
					isOpen
					onClose={() => setCropSrc(null)}
					imageSrc={cropSrc}
					aspect={1}
					cropShape={shape === "square" ? "rect" : "round"}
					onCropComplete={handleCropComplete}
					isProcessing={uploadMutation.isPending}
				/>
			)}
		</>
	);
}
