import { cn } from "@/lib/utils";
import type { ReactNode } from "react";

interface CategoryCardProps {
	icon?: ReactNode;
	title: string;
	count: number;
	color?: string; // Tailwind class or hex color
	children?: ReactNode;
	className?: string;
}

export function CategoryCard({
	icon,
	title,
	count,
	color,
	children,
	className,
}: CategoryCardProps) {
	// Check if color is a hex color (starts with #)
	const isHexColor = color?.startsWith("#");
	const headerStyle = isHexColor
		? { backgroundColor: `${color}20` } // 20 = 12.5% opacity in hex
		: undefined;
	const headerClass = isHexColor ? "" : color || "bg-muted";

	return (
		<div className={cn("rounded-2xl border border-border overflow-hidden", className)}>
			{/* Header */}
			<div
				className={cn("flex items-center justify-between px-4 py-3", headerClass)}
				style={headerStyle}
			>
				<div className="flex items-center gap-2">
					{isHexColor && (
						<div
							className="w-3 h-3 rounded-full flex-shrink-0"
							style={{ backgroundColor: color }}
						/>
					)}
					{icon && <span className="text-muted-foreground">{icon}</span>}
					<span className="font-medium text-foreground">{title}</span>
				</div>
				<span className="text-sm text-muted-foreground">({count})</span>
			</div>

			{/* Content - cards grid */}
			{children && <div className="p-4 bg-card">{children}</div>}
		</div>
	);
}
