import { Button } from "@/components/ui/Button";

interface ErrorCardProps {
	title: string;
	message: string;
	onRetry?: () => void;
	onBack?: () => void;
}

/**
 * Error state card with an icon, message, and optional retry/back actions.
 */
export function ErrorCard({ title, message, onRetry, onBack }: ErrorCardProps) {
	return (
		<div className="w-full bg-card border border-border rounded-2xl p-6 text-center space-y-6">
			{/* Error icon */}
			<div className="w-16 h-16 mx-auto rounded-full bg-red-50 flex items-center justify-center">
				<svg
					className="w-8 h-8 text-red-500"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					strokeWidth={1.5}
					aria-hidden="true"
				>
					<path
						strokeLinecap="round"
						strokeLinejoin="round"
						d="M12 9v3.75m9-.75a9 9 0 1 1-18 0 9 9 0 0 1 18 0Zm-9 3.75h.008v.008H12v-.008Z"
					/>
				</svg>
			</div>

			{/* Error details */}
			<div className="space-y-2">
				<h2 className="text-lg font-semibold text-foreground">{title}</h2>
				<p className="text-sm text-muted-foreground">{message}</p>
			</div>

			{/* Actions */}
			<div className="space-y-3">
				{onRetry && (
					<Button size="lg" variant="primary" className="w-full" onClick={onRetry}>
						Try Again
					</Button>
				)}
				{onBack && (
					<Button size="lg" variant="outline" className="w-full" onClick={onBack}>
						Go Back
					</Button>
				)}
			</div>
		</div>
	);
}
