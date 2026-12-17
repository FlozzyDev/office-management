import { ChevronRight } from "lucide-react";

interface PaletteSectionProps {
	title: string;
	count: number;
	open: boolean;
	onToggle: () => void;
	children: React.ReactNode;
}

/**
 * Collapsible category "folder" for the icon/object palettes. Keeps the
 * palette navigable as the catalog grows — each category collapses to a
 * single row with an item count.
 */
export function PaletteSection({ title, count, open, onToggle, children }: PaletteSectionProps) {
	return (
		<div>
			<button
				type="button"
				onClick={onToggle}
				aria-expanded={open}
				className="w-full flex items-center gap-1.5 rounded-lg px-1.5 py-1 mb-1 hover:bg-pop-50/50 transition-colors"
			>
				<ChevronRight
					className={`w-3.5 h-3.5 text-gray-400 transition-transform duration-150 ${
						open ? "rotate-90" : ""
					}`}
					aria-hidden="true"
				/>
				<span className="text-xs text-gray-600 font-medium">{title}</span>
				<span className="ml-auto text-[10px] text-gray-400 tabular-nums bg-gray-50 rounded-full px-1.5 py-0.5">
					{count}
				</span>
			</button>
			{open && children}
		</div>
	);
}
