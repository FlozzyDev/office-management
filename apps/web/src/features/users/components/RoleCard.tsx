import { CategoryCard } from "@/components/ui/CategoryCard";
import { UserIcon } from "lucide-react";
import type { Role } from "@/lib/api";
import type { ReactNode } from "react";

interface RoleCardProps {
	role: Role;
	userCount: number;
	children?: ReactNode;
	className?: string;
}

export function RoleCard({ role, userCount, children, className }: RoleCardProps) {
	return (
		<CategoryCard
			icon={<UserIcon className="w-4 h-4" aria-hidden="true" />}
			title={role.name}
			count={userCount}
			color="bg-primary/10"
			className={className}
		>
			{children}
		</CategoryCard>
	);
}
