import type { UserAvatar as UserAvatarType } from "@/lib/api";
import { cn, getInitialsAvatarUrl } from "@/lib/utils";

interface UserAvatarProps {
	name?: string | null;
	email?: string | null;
	imageUrl?: string | null;
	avatar?: UserAvatarType | null;
	size?: "sm" | "md" | "lg" | "xl" | "2xl";
	/** Avatar shape. Default: "circle" */
	shape?: "circle" | "square";
	className?: string;
}

const sizeClasses = {
	sm: "w-6 h-6 text-xs",
	md: "w-8 h-8 text-sm",
	lg: "w-10 h-10 text-base",
	xl: "w-16 h-16 text-xl",
	"2xl": "w-32 h-32 text-3xl",
};

export function UserAvatar({
	name,
	email,
	imageUrl,
	avatar,
	size = "md",
	shape = "circle",
	className,
}: UserAvatarProps) {
	let resolvedImageUrl: string;
	// R2 avatars load in CORS mode so the browser caches a copy that carries
	// Access-Control-Allow-Origin — the map canvas loads the same URL into
	// WebGL, and a plain (no-Origin) cached copy is blocked there. `imageUrl`
	// (an SSO provider's profile picture) never reaches the canvas and its
	// host may not allow CORS, so it stays a plain image.
	let crossOrigin: "anonymous" | undefined;

	if ((avatar?.type === "custom" || avatar?.type === "preset") && avatar.url) {
		resolvedImageUrl = avatar.url;
		crossOrigin = "anonymous";
	} else if (imageUrl) {
		resolvedImageUrl = imageUrl;
	} else {
		resolvedImageUrl = getInitialsAvatarUrl(name, email);
	}

	const shapeClass = shape === "square" ? "rounded-lg" : "rounded-full";

	return (
		<img
			src={resolvedImageUrl}
			crossOrigin={crossOrigin}
			alt={name || email || "User"}
			className={cn("object-cover", shapeClass, sizeClasses[size], className)}
		/>
	);
}
