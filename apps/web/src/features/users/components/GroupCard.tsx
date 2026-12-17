import { CategoryCard } from "@/components/ui/CategoryCard";
import { UsersIcon } from "lucide-react";
import type { UserGroup } from "@/lib/api";
import type { ReactNode } from "react";

interface GroupCardProps {
	group: UserGroup;
	userCount: number;
	children?: ReactNode;
	className?: string;
}

export function GroupCard({ group, userCount, children, className }: GroupCardProps) {
	return (
		<CategoryCard
			icon={<UsersIcon className="w-4 h-4" aria-hidden="true" />}
			title={group.name}
			count={userCount}
			color="bg-blue-500/10"
			className={className}
		>
			{children}
		</CategoryCard>
	);
}
