import { cn } from "@/lib/utils";
import type { ComponentType, ReactNode } from "react";

interface SectionCardProps {
	/** Icon rendered in the soft sage chip */
	icon: ComponentType<{ className?: string }>;
	title: string;
	subtitle?: string;
	/** Right side of the header row (pills, toolbars, counts) */
	actions?: ReactNode;
	children: ReactNode;
	className?: string;
	"data-testid"?: string;
}

/**
 * Contained dashboard module: white card with a consistent header
 * (sage icon chip + title + subtitle, actions right-aligned) and a body.
 *
 * The map's soft-shadow language (shadow-black/5) makes modules read as
 * physical objects on the muted canvas instead of floating outlines.
 * Deliberately no overflow clipping — bodies with dropdowns (day cards)
 * must be able to escape; scrolling bodies manage their own overflow.
 */
export function SectionCard({
	icon: Icon,
	title,
	subtitle,
	actions,
	children,
	className,
	"data-testid": testId,
}: SectionCardProps) {
	return (
		<section
			className={cn(
				"bg-card border border-gray-100 rounded-2xl shadow-sm shadow-black/5",
				className,
			)}
			data-testid={testId}
		>
			<div className="flex flex-wrap items-center gap-3 px-5 py-4 border-b border-gray-100">
				<span
					className="w-9 h-9 rounded-xl bg-pop-50 text-pop-600 flex items-center justify-center shrink-0"
					aria-hidden="true"
				>
					<Icon className="w-[18px] h-[18px]" />
				</span>
				<div className="min-w-0">
					<h2 className="text-sm font-semibold text-foreground leading-tight">{title}</h2>
					{subtitle && <p className="text-xs text-muted-foreground mt-0.5">{subtitle}</p>}
				</div>
				{actions && <div className="ml-auto flex items-center gap-2">{actions}</div>}
			</div>
			{children}
		</section>
	);
}
