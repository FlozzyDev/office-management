import type { ReactNode } from "react";

interface SidebarProps {
	position: "left" | "right";
	/** Tailwind width class. Defaults to `w-[var(--sidebar-w)]` so the sidebar
	 * tracks the responsive token in `_layout-tokens.css`. */
	width?: string;
	isOpen: boolean;
	children: ReactNode;
	className?: string;
}

/**
 * Reusable sidebar component with overlay positioning.
 *
 * This is a pure positioning container that handles:
 * - Left or right positioning (absolute overlay)
 * - Slide animation on open/close
 * - Width control (responsive by default — tracks `--sidebar-w`)
 *
 * The children are responsible for their own styling (background,
 * borders, headers, etc.). Use with SidebarLayout for proper overlay
 * behavior where the main content doesn't resize when sidebars open/close.
 */
export function Sidebar({
	position,
	width = "w-[var(--sidebar-w)]",
	isOpen,
	children,
	className = "",
}: SidebarProps) {
	const positionClass = position === "left" ? "left-0" : "right-0";

	const translateClass = !isOpen
		? position === "left"
			? "-translate-x-full"
			: "translate-x-full"
		: "translate-x-0";

	return (
		<div
			className={`
				absolute top-0 bottom-0 z-10
				flex flex-col overflow-hidden
				transition-transform duration-300 ease-out
				${width}
				${positionClass}
				${translateClass}
				${className}
			`}
		>
			{children}
		</div>
	);
}
