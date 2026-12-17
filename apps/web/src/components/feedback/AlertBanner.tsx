import { cn } from "@/lib/utils";
import { X } from "lucide-react";

const VARIANT_STYLES = {
	error: "bg-red-500/10 text-red-500",
	success: "bg-green-500/10 text-green-500",
	warning: "bg-orange-500/10 text-orange-500",
	info: "bg-blue-500/10 text-blue-500",
} as const;

interface AlertBannerProps {
	variant: "error" | "success" | "warning" | "info";
	message: string;
	/** Optional dismiss handler. When provided, a close button is shown. */
	onDismiss?: () => void;
	className?: string;
}

/**
 * AlertBanner - Lightweight colored banner for error/success/warning/info states.
 *
 * Usage:
 * ```tsx
 * {error && <AlertBanner variant="error" message={error} />}
 * {success && <AlertBanner variant="success" message={success} />}
 * ```
 */
export function AlertBanner({ variant, message, onDismiss, className }: AlertBannerProps) {
	return (
		<div className={cn("text-sm p-3 rounded-lg", VARIANT_STYLES[variant], className)}>
			<div className="flex items-start justify-between gap-2">
				<span>{message}</span>
				{onDismiss && (
					<button
						type="button"
						onClick={onDismiss}
						className="flex-shrink-0 p-0.5 rounded hover:bg-black/5 transition-colors"
						aria-label="Dismiss"
					>
						<X className="w-3.5 h-3.5" />
					</button>
				)}
			</div>
		</div>
	);
}
