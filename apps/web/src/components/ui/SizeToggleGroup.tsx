import { cn } from "@/lib/utils";
import { Maximize2, Grid3X3, Minimize2 } from "lucide-react";
import type { CardMode } from "@/types/card";

interface SizeToggleGroupProps {
	value: CardMode;
	onChange: (mode: CardMode) => void;
	disabled?: boolean;
}

export function SizeToggleGroup({ value, onChange, disabled = false }: SizeToggleGroupProps) {
	const options: { mode: CardMode; icon: typeof Maximize2; label: string }[] = [
		{ mode: "full", icon: Maximize2, label: "Full" },
		{ mode: "small", icon: Grid3X3, label: "Small" },
		{ mode: "mini", icon: Minimize2, label: "Mini" },
	];

	return (
		<fieldset className="flex gap-0.5 p-1 bg-muted rounded-lg border-0" aria-label="Card size">
			{options.map(({ mode, icon: Icon, label }) => (
				<button
					key={mode}
					type="button"
					className={cn(
						"flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all",
						value === mode
							? "bg-background shadow-sm text-foreground"
							: "text-muted-foreground hover:text-foreground hover:bg-muted-foreground/10",
						disabled && "opacity-50 cursor-not-allowed",
					)}
					onClick={() => !disabled && onChange(mode)}
					disabled={disabled}
					aria-pressed={value === mode}
					aria-label={`${label} size`}
				>
					<Icon className="w-3.5 h-3.5" aria-hidden="true" />
					<span>{label}</span>
				</button>
			))}
		</fieldset>
	);
}
