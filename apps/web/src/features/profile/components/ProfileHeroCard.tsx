import { Button, Input } from "@/components";
import { PencilIcon } from "@/components/icons/ui-icons";
import { useThemeContext } from "@/components/providers";
import { type CurrentUser, profileApi } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { AvatarUploader } from "../../users/components/shared/AvatarUploader";

interface ProfileHeroCardProps {
	profile: CurrentUser;
}

/**
 * Hero card for the Profile tab — large square avatar over the user's name and
 * a soft warm-tinted background to set the cozy tone of the page.
 */
export function ProfileHeroCard({ profile }: ProfileHeroCardProps) {
	const queryClient = useQueryClient();
	const { user: authUser } = useAuthStore();
	const setUser = useAuthStore((state) => state.setUser);
	const { orgName } = useThemeContext();

	const [isEditing, setIsEditing] = useState(false);
	const [firstName, setFirstName] = useState("");
	const [lastName, setLastName] = useState("");

	const displayName =
		profile.name ||
		[profile.firstName, profile.lastName].filter(Boolean).join(" ") ||
		profile.email;

	const updateName = useMutation({
		mutationFn: (data: { name: string; firstName: string; lastName: string }) =>
			profileApi.update(data),
		onSuccess: (_result, variables) => {
			queryClient.invalidateQueries({ queryKey: ["profile"] });
			if (authUser && variables.name) {
				setUser({ ...authUser, name: variables.name });
			}
			setIsEditing(false);
			toast.success("Profile updated");
		},
		onError: (err) => {
			toast.error(err instanceof Error ? err.message : "Failed to update profile");
		},
	});

	const handleStartEdit = () => {
		setFirstName(profile.firstName || "");
		setLastName(profile.lastName || "");
		setIsEditing(true);
	};

	const handleSave = () => {
		const name = [firstName.trim(), lastName.trim()].filter(Boolean).join(" ");
		updateName.mutate({
			name,
			firstName: firstName.trim(),
			lastName: lastName.trim(),
		});
	};

	const handleCancel = () => {
		setIsEditing(false);
		setFirstName("");
		setLastName("");
	};

	return (
		<div className="bg-gradient-to-br from-pop-50/40 via-card to-card border border-gray-100 rounded-2xl p-8 shadow-sm">
			<div className="flex flex-col items-center text-center">
				<AvatarUploader
					userId={profile.id}
					userName={displayName}
					userEmail={profile.email}
					currentAvatar={profile.avatar}
					selfService
					shape="square"
					size="2xl"
				/>

				<div className="mt-5 w-full max-w-sm">
					{isEditing ? (
						<div className="space-y-3">
							<div className="grid grid-cols-2 gap-3">
								<Input
									label="First name"
									value={firstName}
									onChange={(e) => setFirstName(e.target.value)}
									placeholder="First name"
									disabled={updateName.isPending}
								/>
								<Input
									label="Last name"
									value={lastName}
									onChange={(e) => setLastName(e.target.value)}
									placeholder="Last name"
									disabled={updateName.isPending}
								/>
							</div>
							<div className="flex justify-center gap-2">
								<Button
									size="sm"
									onClick={handleSave}
									disabled={updateName.isPending}
									isLoading={updateName.isPending}
								>
									Save
								</Button>
								<Button
									size="sm"
									variant="ghost"
									onClick={handleCancel}
									disabled={updateName.isPending}
								>
									Cancel
								</Button>
							</div>
						</div>
					) : (
						<>
							<h2 className="text-2xl font-semibold text-foreground">{displayName}</h2>
							<p className="text-sm text-muted-foreground mt-1">
								{authUser?.roleName ?? "Member"}
								{orgName ? ` · ${orgName}` : ""}
							</p>
							<Button size="sm" variant="ghost" className="mt-3" onClick={handleStartEdit}>
								<PencilIcon className="w-4 h-4 mr-1" />
								Edit name
							</Button>
						</>
					)}
				</div>
			</div>
		</div>
	);
}
