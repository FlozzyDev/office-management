import { cn } from "@/lib/utils";
import { type ButtonHTMLAttributes, forwardRef } from "react";
import { Spinner } from "./Spinner";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
	variant?:
		| "primary"
		| "secondary"
		| "outline"
		| "ghost"
		| "danger"
		| "danger-outline"
		| "destructive"
		| "pop"
		| "warning";
	size?: "sm" | "md" | "lg";
	isLoading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
	(
		{ className, variant = "primary", size = "md", isLoading, children, disabled, ...props },
		ref,
	) => {
		const baseStyles =
			"inline-flex items-center justify-center font-medium rounded-full transition-all duration-150 cursor-pointer focus:outline-none focus:ring-2 focus:ring-offset-2 disabled:opacity-50 disabled:cursor-not-allowed";

		const variants = {
			// Primary: black bg on light, white bg on dark
			primary: "bg-brand-primary text-white hover:bg-gray-800 focus:ring-ring",
			// Secondary: light gray bg on light, dark gray bg on dark
			secondary: "bg-gray-100 text-gray-900 hover:bg-gray-200 focus:ring-ring",
			// Outline: gray border
			outline: "border border-border text-foreground hover:bg-muted focus:ring-ring",
			// Ghost: transparent bg
			ghost: "text-foreground hover:bg-muted focus:ring-ring",
			// Danger/Destructive: soft coral/rose bg
			danger: "bg-destructive text-destructive-foreground hover:bg-red-400 focus:ring-destructive",
			"danger-outline":
				"border border-red-300/40 text-red-400 hover:bg-red-500/10 focus:ring-destructive",
			destructive:
				"bg-destructive text-destructive-foreground hover:bg-red-400 focus:ring-destructive",
			// Pop: sage green bg (for attention-grabbing CTAs)
			pop: "bg-brand-pop text-pop-contrast hover:bg-pop-500 focus:ring-ring",
			// Warning: amber/orange bg
			warning: "bg-orange-500 text-white hover:bg-orange-600 focus:ring-orange-500",
		};

		const sizes = {
			sm: "px-4 py-1.5 text-sm",
			md: "px-5 py-2 text-sm",
			lg: "px-8 py-3 text-base",
		};

		return (
			<button
				ref={ref}
				className={cn(baseStyles, variants[variant], sizes[size], className)}
				disabled={disabled || isLoading}
				{...props}
			>
				{isLoading && <Spinner size="sm" className="mr-2" />}
				{children}
			</button>
		);
	},
);

Button.displayName = "Button";
