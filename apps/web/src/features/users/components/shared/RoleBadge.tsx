import { cn } from "@/lib/utils";
import type { Role } from "@/lib/api";

interface RoleBadgeProps {
	role: Role | string;
	size?: "sm" | "md";
	className?: string;
}

const sizeClasses = {
	sm: "text-xs",
	md: "text-xs",
};

function getRoleName(role: Role | string): string {
	if (typeof role === "string") {
		return role;
	}
	return role.name;
}

export function RoleBadge({ role, size = "md", className }: RoleBadgeProps) {
	const roleName = getRoleName(role);

	return (
		<span className={cn("inline-block text-center text-foreground", sizeClasses[size], className)}>
			{roleName}
		</span>
	);
}
