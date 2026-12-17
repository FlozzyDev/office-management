import { Pencil } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";
import type { UserAvatar as UserAvatarType } from "@/lib/api";
import { AvatarPickerModal } from "./AvatarPickerModal";
import { UserAvatar } from "./UserAvatar";

interface AvatarUploaderProps {
	userId: string;
	userName: string;
	userEmail: string;
	currentAvatar?: UserAvatarType | null;
	isReadOnly?: boolean;
	/** Use self-service endpoint (/api/me/avatar) instead of admin endpoint */
	selfService?: boolean;
	/** Avatar shape. Default: "circle" */
	shape?: "circle" | "square";
	/** Avatar size. Default: "xl" */
	size?: "xl" | "2xl";
}

/**
 * Avatar with an edit affordance — opens the AvatarPickerModal where the
 * user can upload a photo, pick a built-in default, or reset to initials.
 */
export function AvatarUploader({
	userId,
	userName,
	userEmail,
	currentAvatar,
	isReadOnly = false,
	selfService = false,
	shape = "circle",
	size = "xl",
}: AvatarUploaderProps) {
	const [isPickerOpen, setIsPickerOpen] = useState(false);

	const editButtonShapeClass = shape === "square" ? "right-1.5 bottom-1.5" : "right-0 bottom-0";

	return (
		<div className="relative">
			<div className="relative inline-block">
				<UserAvatar
					name={userName}
					email={userEmail}
					avatar={currentAvatar}
					size={size}
					shape={shape}
				/>

				{!isReadOnly && (
					<button
						type="button"
						onClick={() => setIsPickerOpen(true)}
						aria-label="Edit photo"
						className={cn(
							"absolute flex items-center justify-center w-9 h-9 rounded-full",
							"bg-card border border-gray-200 shadow-md",
							"text-foreground hover:bg-pop-50 hover:border-pop-300 hover:text-pop-700",
							"transition-colors duration-150",
							"focus:outline-none focus-visible:ring-2 focus-visible:ring-pop-500/40",
							editButtonShapeClass,
						)}
					>
						<Pencil className="w-4 h-4" aria-hidden="true" />
					</button>
				)}
			</div>

			{isPickerOpen && (
				<AvatarPickerModal
					isOpen
					onClose={() => setIsPickerOpen(false)}
					userId={userId}
					userName={userName}
					userEmail={userEmail}
					currentAvatar={currentAvatar}
					selfService={selfService}
					shape={shape}
				/>
			)}
		</div>
	);
}
