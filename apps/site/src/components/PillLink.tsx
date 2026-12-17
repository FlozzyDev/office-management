import { cn } from "@/lib/utils";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";

type PillTone = "navy" | "cream" | "outline";
type PillSize = "md" | "sm";

interface PillLinkProps {
	to: string;
	tone?: PillTone;
	size?: PillSize;
	className?: string;
	children: ReactNode;
}

const TONE_CLASSES: Record<PillTone, string> = {
	navy: "bg-navy text-white shadow-[0_8px_18px_rgba(41,66,86,0.22)] hover:bg-navy-dark hover:shadow-[0_10px_24px_rgba(41,66,86,0.3)]",
	cream: "bg-cream text-text hover:bg-white",
	outline: "border-[1.5px] border-cream-border bg-white text-text hover:bg-cream",
};

const SIZE_CLASSES: Record<PillSize, string> = {
	md: "px-[26px] py-[13px] text-[15px]",
	sm: "px-5 py-2 text-sm",
};

/** Rounded pill link. A router link for site paths, a plain anchor for full addresses. */
export function PillLink({ to, tone = "navy", size = "md", className, children }: PillLinkProps) {
	const classes = cn(
		"inline-flex items-center justify-center gap-2 rounded-full font-semibold transition-all",
		TONE_CLASSES[tone],
		SIZE_CLASSES[size],
		className,
	);
	if (/^https?:\/\//.test(to)) {
		return (
			<a href={to} className={classes}>
				{children}
			</a>
		);
	}
	return (
		<Link to={to} className={classes}>
			{children}
		</Link>
	);
}
