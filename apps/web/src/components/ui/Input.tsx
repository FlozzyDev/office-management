import { forwardRef, type InputHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
	label?: string;
	error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
	({ className, label, error, id, ...props }, ref) => {
		return (
			<div className="space-y-1">
				{label && (
					<label htmlFor={id} className="block text-sm font-medium text-foreground">
						{label}
					</label>
				)}
				<input
					ref={ref}
					id={id}
					className={cn(
						// 16px on touch screens (below sm) — iOS Safari auto-zooms any
						// focused input under 16px, which wrecks the mobile flows
						"block w-full px-4 py-2.5 border rounded-xl text-base sm:text-sm transition-colors bg-input text-foreground",
						"placeholder:text-muted-foreground",
						"focus:outline-none focus:ring-2 focus:ring-ring/20 focus:border-ring",
						"disabled:bg-muted disabled:text-muted-foreground",
						error
							? "border-destructive focus:ring-destructive/20 focus:border-destructive"
							: "border-border hover:border-muted-foreground/30",
						className,
					)}
					{...props}
				/>
				{error && <p className="text-sm text-destructive">{error}</p>}
			</div>
		);
	},
);

Input.displayName = "Input";
