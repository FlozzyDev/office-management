interface FeatureBannerProps {
	status: "coming-soon" | "beta" | "upgrade";
	children: React.ReactNode;
	className?: string;
}

const statusConfig = {
	"coming-soon": {
		text: "Coming Soon",
		bgColor: "bg-gray-500",
		textColor: "text-white",
	},
	beta: {
		text: "Beta",
		bgColor: "bg-orange-500",
		textColor: "text-pop-contrast",
	},
	upgrade: {
		text: "Upgrade",
		bgColor: "bg-primary-500",
		textColor: "text-white",
	},
};

/**
 * FeatureBanner - Wraps content with a diagonal ribbon banner indicating feature status
 *
 * Usage:
 * ```tsx
 * <FeatureBanner status="coming-soon">
 *   <Button>Upload CSV</Button>
 * </FeatureBanner>
 * ```
 */
export function FeatureBanner({ status, children, className = "" }: FeatureBannerProps) {
	const config = statusConfig[status];

	return (
		<div className={`relative overflow-hidden ${className}`}>
			{/* Disabled content */}
			<div className="opacity-50 pointer-events-none">{children}</div>

			{/* Diagonal ribbon banner */}
			<div
				className={`absolute top-0 right-0 ${config.bgColor} ${config.textColor} text-xs font-semibold py-1 px-8 transform rotate-45 translate-x-6 -translate-y-1 shadow-sm`}
				style={{
					transformOrigin: "center",
				}}
			>
				{config.text}
			</div>
		</div>
	);
}
