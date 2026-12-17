import { cn } from "@/lib/utils";
import { Filter, X } from "lucide-react";
import { Button } from "./Button";

interface FilterByButtonProps {
	isFilterMode: boolean;
	hasActiveFilter: boolean;
	onEnterFilterMode: () => void;
	onClearFilter: () => void;
	className?: string;
}

export function FilterByButton({
	isFilterMode,
	hasActiveFilter,
	onEnterFilterMode,
	onClearFilter,
	className,
}: FilterByButtonProps) {
	// Active filter state - show "Clear Filter"
	if (hasActiveFilter) {
		return (
			<Button
				variant="ghost"
				size="sm"
				onClick={onClearFilter}
				className={cn("text-primary-600 hover:text-primary-700 hover:bg-primary-50", className)}
			>
				<X className="w-4 h-4 mr-1.5" />
				Clear Filter
			</Button>
		);
	}

	// In filter mode but no filter selected - show "Cancel"
	if (isFilterMode) {
		return (
			<Button
				variant="ghost"
				size="sm"
				onClick={onClearFilter}
				className={cn("text-muted-foreground hover:text-foreground", className)}
			>
				Cancel
			</Button>
		);
	}

	// Default state - show "Filter By"
	return (
		<Button
			variant="ghost"
			size="sm"
			onClick={onEnterFilterMode}
			className={cn("text-muted-foreground hover:text-foreground", className)}
		>
			<Filter className="w-4 h-4 mr-1.5" />
			Filter By
		</Button>
	);
}
