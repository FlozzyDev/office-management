import type { Place } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";

interface PlaceChildrenListProps {
	parent: Place;
	places: Place[];
	/** Click handler — wired to the same selection flow as the canvas cards. */
	onSelectPlace: (placeId: string) => void;
}

/**
 * Single-level collapsible child list for the Site / Building detail
 * panels. Sites show their Buildings; Buildings show their Floors.
 * Floors render nothing (they have no managed children at this level).
 */
export function PlaceChildrenList({ parent, places, onSelectPlace }: PlaceChildrenListProps) {
	// Default collapsed — the user opts into the list rather than seeing
	// every child expanded by default.
	const [collapsed, setCollapsed] = useState(true);

	const { children, label } = useMemo(() => {
		const byName = (a: Place, b: Place) => a.name.localeCompare(b.name);
		if (parent.type === "Site") {
			return {
				children: places
					.filter((p) => p.type === "Building" && p.parent_id === parent._id)
					.sort(byName),
				label: "Buildings",
			};
		}
		if (parent.type === "Building") {
			return {
				children: places
					.filter((p) => p.type === "Floor" && p.parent_id === parent._id)
					.sort(byName),
				label: "Floors",
			};
		}
		return { children: [] as Place[], label: "" };
	}, [parent, places]);

	if (parent.type !== "Site" && parent.type !== "Building") return null;
	if (children.length === 0) return null;

	return (
		<div className="mb-4">
			<button
				type="button"
				onClick={() => setCollapsed((c) => !c)}
				className="flex items-center gap-1 mb-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider hover:text-foreground transition-colors"
			>
				<ChevronRight
					className={cn("w-3 h-3 transition-transform", !collapsed && "rotate-90")}
					aria-hidden="true"
				/>
				{label} ({children.length})
			</button>
			{!collapsed && (
				<div className="space-y-0.5">
					{children.map((child) => (
						<button
							key={child._id}
							type="button"
							onClick={() => onSelectPlace(child._id)}
							className="w-full text-left text-sm px-3 py-1.5 rounded-lg hover:bg-pop-50 hover:text-pop-700 transition-colors truncate"
						>
							{child.name}
						</button>
					))}
				</div>
			)}
		</div>
	);
}
