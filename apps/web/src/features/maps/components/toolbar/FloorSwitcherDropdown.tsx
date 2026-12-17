import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui";
import { placesApi } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import { useGuardedNavigate } from "@/hooks/useGuardedNavigate";
import { Check, ChevronDown } from "lucide-react";

interface FloorSwitcherDropdownProps {
	buildingId: string;
	currentFloorId: string;
	currentFloorName: string;
}

export function FloorSwitcherDropdown({
	buildingId,
	currentFloorId,
	currentFloorName,
}: FloorSwitcherDropdownProps) {
	// Guarded: switching floors mid-edit asks about unsaved changes first.
	const navigate = useGuardedNavigate();

	const { data: children = [] } = useQuery({
		queryKey: ["placeChildren", buildingId],
		queryFn: () => placesApi.getChildren(buildingId),
		enabled: !!buildingId,
	});

	const floors = children
		.filter((p) => p.type === "Floor")
		.sort((a, b) => (a.orderKey ?? a.name).localeCompare(b.orderKey ?? b.name));

	// Single floor — no dropdown needed
	if (floors.length <= 1) {
		return <span>{currentFloorName}</span>;
	}

	return (
		<DropdownMenu>
			<DropdownMenuTrigger asChild>
				<button
					type="button"
					className="inline-flex items-center gap-0.5 hover:text-foreground transition-colors"
				>
					{currentFloorName}
					<ChevronDown className="w-3 h-3" aria-hidden="true" />
				</button>
			</DropdownMenuTrigger>
			<DropdownMenuContent align="start">
				{floors.map((floor) => {
					const isCurrent = floor._id === currentFloorId;
					return (
						<DropdownMenuItem
							key={floor._id}
							disabled={isCurrent}
							onClick={() => {
								if (!isCurrent) {
									navigate(`/maps/${floor._id}`);
								}
							}}
						>
							{isCurrent && <Check className="w-4 h-4" aria-hidden="true" />}
							<span className={isCurrent ? "" : "pl-6"}>{floor.name}</span>
						</DropdownMenuItem>
					);
				})}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
