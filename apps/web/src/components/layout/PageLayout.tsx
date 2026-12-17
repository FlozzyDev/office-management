import type { ReactNode } from "react";

interface PageHeaderProps {
	title: string;
	subtitle?: string;
	actions?: ReactNode;
}

/**
 * Consistent page header for admin pages
 */
export function PageHeader({ title, subtitle, actions }: PageHeaderProps) {
	return (
		<div className="flex items-center justify-between px-6 py-3 bg-card border-b border-border shrink-0">
			<div>
				<h1 className="text-sm font-semibold text-card-foreground">{title}</h1>
				{subtitle && <p className="text-xs text-muted-foreground">{subtitle}</p>}
			</div>
			{actions && <div className="flex gap-2">{actions}</div>}
		</div>
	);
}

interface PageContainerProps {
	children: ReactNode;
}

/**
 * Full-height page container with header support
 * Use with PageHeader for consistent layout
 * Background is transparent to show AdminLayout's grid pattern
 */
export function PageContainer({ children }: PageContainerProps) {
	return <div className="flex flex-col h-screen">{children}</div>;
}

interface PageContentProps {
	children: ReactNode;
	/** Add padding to the content area (default: true) */
	padded?: boolean;
}

/**
 * Scrollable content area below the header
 */
export function PageContent({ children, padded = true }: PageContentProps) {
	return <div className={`flex-1 overflow-auto ${padded ? "p-6" : ""}`}>{children}</div>;
}
