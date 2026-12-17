import { AppLogo } from "@/components/branding";
import { cn } from "@/lib/utils";

interface CheckInLayoutProps {
	children: React.ReactNode;
	className?: string;
}

/**
 * Minimal mobile-first layout for check-in pages.
 * No sidebar, no admin header — just a centered container with the app logo.
 */
export function CheckInLayout({ children, className }: CheckInLayoutProps) {
	return (
		<div className="min-h-dvh bg-background flex flex-col items-center">
			<div
				className={cn(
					"w-full max-w-[480px] px-6 py-8 flex flex-col items-center flex-1",
					className,
				)}
			>
				{/* Brand logo */}
				<div className="mb-8">
					<AppLogo size={32} />
				</div>

				{/* Page content */}
				<div className="w-full flex-1 flex flex-col">{children}</div>
			</div>
		</div>
	);
}
