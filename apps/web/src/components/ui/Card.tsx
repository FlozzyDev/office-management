import { cn } from "@/lib/utils";
import type { HTMLAttributes } from "react";

interface CardProps extends HTMLAttributes<HTMLDivElement> {}

export function Card({ className, children, ...props }: CardProps) {
	return (
		<div className={cn("bg-card rounded-2xl shadow-sm border border-border", className)} {...props}>
			{children}
		</div>
	);
}

export function CardHeader({ className, children, ...props }: CardProps) {
	return (
		<div className={cn("px-6 py-4 border-b border-border", className)} {...props}>
			{children}
		</div>
	);
}

export function CardTitle({ className, children, ...props }: CardProps) {
	return (
		<h3 className={cn("text-lg font-semibold text-card-foreground", className)} {...props}>
			{children}
		</h3>
	);
}

export function CardContent({ className, children, ...props }: CardProps) {
	return (
		<div className={cn("px-6 py-4", className)} {...props}>
			{children}
		</div>
	);
}
