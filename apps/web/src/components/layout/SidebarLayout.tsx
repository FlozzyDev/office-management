import type { ReactNode } from "react";

interface SidebarLayoutProps {
	leftSidebar?: ReactNode;
	rightSidebar?: ReactNode;
	children: ReactNode;
}

/**
 * Layout container for sidebar overlay pattern.
 *
 * The main content (children) fills the entire space, and sidebars
 * overlay on top. This ensures the main content never resizes when
 * sidebars open or close.
 *
 * Usage:
 * ```tsx
 * <SidebarLayout
 *   leftSidebar={<Sidebar position="left" isOpen={leftOpen}>...</Sidebar>}
 *   rightSidebar={<Sidebar position="right" isOpen={rightOpen}>...</Sidebar>}
 * >
 *   <MainContent />
 * </SidebarLayout>
 * ```
 */
export function SidebarLayout({ leftSidebar, rightSidebar, children }: SidebarLayoutProps) {
	return (
		<div className="relative flex-1 overflow-hidden">
			{/* Main content - fills entire space */}
			<div className="absolute inset-0 flex flex-col">{children}</div>

			{/* Sidebars overlay on top */}
			{leftSidebar}
			{rightSidebar}
		</div>
	);
}
