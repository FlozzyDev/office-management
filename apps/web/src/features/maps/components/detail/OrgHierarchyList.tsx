import type { Place } from "@/lib/api";
import { cn } from "@/lib/utils";
import { ChevronRight } from "lucide-react";
import { useMemo, useState } from "react";

interface OrgHierarchyListProps {
	places: Place[];
	/** Called when a Site / Building / Floor row is clicked. */
	onSelectPlace: (placeId: string) => void;
}

/**
 * Hierarchical list rendered inside the Organization detail panel.
 * Sites are top-level; each Site nests a "Buildings" subsection that
 * collapses / expands; each Building nests a "Floors" subsection.
 * Clicking any row routes through `onSelectPlace`, which is wired to
 * the canvas selection flow (animation + pan + right-panel swap).
 */
export function OrgHierarchyList({ places, onSelectPlace }: OrgHierarchyListProps) {
	const { sites, buildingsBySite, floorsByBuilding } = useMemo(() => {
		const sites: Place[] = [];
		const buildingsBySite = new Map<string, Place[]>();
		const floorsByBuilding = new Map<string, Place[]>();
		for (const p of places) {
			if (p.type === "Site") {
				sites.push(p);
			} else if (p.type === "Building" && p.parent_id) {
				const list = buildingsBySite.get(p.parent_id) ?? [];
				list.push(p);
				buildingsBySite.set(p.parent_id, list);
			} else if (p.type === "Floor" && p.parent_id) {
				const list = floorsByBuilding.get(p.parent_id) ?? [];
				list.push(p);
				floorsByBuilding.set(p.parent_id, list);
			}
		}
		const byName = (a: Place, b: Place) => a.name.localeCompare(b.name);
		sites.sort(byName);
		for (const list of buildingsBySite.values()) list.sort(byName);
		for (const list of floorsByBuilding.values()) list.sort(byName);
		return { sites, buildingsBySite, floorsByBuilding };
	}, [places]);

	// Track expanded ids (default: empty = everything collapsed, so the panel
	// stays compact when first opened and the user opts into deeper levels).
	const [expanded, setExpanded] = useState<Set<string>>(new Set());
	const toggle = (id: string) => {
		setExpanded((prev) => {
			const next = new Set(prev);
			if (next.has(id)) next.delete(id);
			else next.add(id);
			return next;
		});
	};

	if (sites.length === 0) {
		return (
			<p className="text-sm text-muted-foreground italic">
				No sites yet. Create one to start adding buildings and floors.
			</p>
		);
	}

	return (
		<div className="space-y-1">
			<SectionLabel>Sites</SectionLabel>
			{sites.map((site) => {
				const buildings = buildingsBySite.get(site._id) ?? [];
				const isSiteCollapsed = !expanded.has(site._id);
				return (
					<div key={site._id}>
						<Row
							label={site.name}
							hasChildren={buildings.length > 0}
							isCollapsed={isSiteCollapsed}
							onToggle={() => toggle(site._id)}
							onSelect={() => onSelectPlace(site._id)}
						/>
						{!isSiteCollapsed && buildings.length > 0 && (
							<div className="ml-3 pl-3 border-l border-gray-100 space-y-0.5 my-1">
								<SectionLabel sub>Buildings</SectionLabel>
								{buildings.map((building) => {
									const floors = floorsByBuilding.get(building._id) ?? [];
									const isBuildingCollapsed = !expanded.has(building._id);
									return (
										<div key={building._id}>
											<Row
												label={building.name}
												hasChildren={floors.length > 0}
												isCollapsed={isBuildingCollapsed}
												onToggle={() => toggle(building._id)}
												onSelect={() => onSelectPlace(building._id)}
											/>
											{!isBuildingCollapsed && floors.length > 0 && (
												<div className="ml-3 pl-3 border-l border-gray-100 space-y-0.5 my-1">
													<SectionLabel sub>Floors</SectionLabel>
													{floors.map((floor) => (
														<Row
															key={floor._id}
															label={floor.name}
															onSelect={() => onSelectPlace(floor._id)}
														/>
													))}
												</div>
											)}
										</div>
									);
								})}
							</div>
						)}
					</div>
				);
			})}
		</div>
	);
}

function SectionLabel({
	children,
	sub = false,
}: {
	children: React.ReactNode;
	sub?: boolean;
}) {
	return (
		<div
			className={cn(
				"font-semibold uppercase tracking-wider px-1",
				sub ? "text-[10px] text-muted-foreground/70 pt-1" : "text-xs text-muted-foreground mb-1",
			)}
		>
			{children}
		</div>
	);
}

interface RowProps {
	label: string;
	hasChildren?: boolean;
	isCollapsed?: boolean;
	onToggle?: () => void;
	onSelect: () => void;
}

function Row({ label, hasChildren, isCollapsed, onToggle, onSelect }: RowProps) {
	return (
		<div className="flex items-center gap-0.5">
			{hasChildren ? (
				<button
					type="button"
					onClick={onToggle}
					className="p-1 rounded text-gray-400 hover:text-gray-600 hover:bg-gray-100 transition-colors"
					aria-label={isCollapsed ? "Expand" : "Collapse"}
				>
					<ChevronRight
						className={cn("w-3 h-3 transition-transform", !isCollapsed && "rotate-90")}
					/>
				</button>
			) : (
				<span className="w-5" />
			)}
			<button
				type="button"
				onClick={onSelect}
				className="flex-1 text-left text-sm px-2 py-1 rounded-lg hover:bg-pop-50 hover:text-pop-700 transition-colors truncate"
			>
				{label}
			</button>
		</div>
	);
}
