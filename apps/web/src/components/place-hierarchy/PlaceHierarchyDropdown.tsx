import { useMemo } from "react";
import type { Place } from "@/lib/api";

type PlaceType = "Site" | "Building" | "Floor";

interface PlaceHierarchyDropdownProps {
	/** ID for the select element (for label association) */
	id?: string;
	/** Array of all places to build hierarchy from */
	places: Place[];
	/** Currently selected place ID */
	selectedPlaceId: string | null;
	/** Called when a place is selected */
	onSelect: (placeId: string, placeType: PlaceType, placeName: string) => void;
	/** Placeholder text when nothing selected */
	placeholder?: string;
	/** Additional class names */
	className?: string;
	/** Whether the dropdown is disabled */
	disabled?: boolean;
}

interface BuildingWithFloors {
	building: Place;
	floors: Place[];
}

interface SiteHierarchy {
	site: Place;
	buildings: BuildingWithFloors[];
}

interface FlatOption {
	id: string;
	label: string;
	type: PlaceType;
	name: string;
	indent: number;
}

/**
 * PlaceHierarchyDropdown - Nested dropdown for selecting places
 *
 * Shows places in hierarchical structure with visual indentation:
 * - Site (selectable)
 *   └─ Building (selectable, indented)
 *      └─ Floor (selectable, double-indented)
 *
 * Used for filtering reservations by location.
 */
export function PlaceHierarchyDropdown({
	id,
	places,
	selectedPlaceId,
	onSelect,
	placeholder = "Select a location...",
	className = "",
	disabled = false,
}: PlaceHierarchyDropdownProps) {
	// Build hierarchy: Site → Building → Floor (sorted by orderKey)
	const hierarchy = useMemo((): SiteHierarchy[] => {
		// Sort helper - by orderKey if available, else by name
		const sortByOrderKey = (a: Place, b: Place) => {
			if (a.orderKey && b.orderKey) {
				return a.orderKey.localeCompare(b.orderKey);
			}
			return a.name.localeCompare(b.name);
		};

		const sites = places.filter((p) => p.type === "Site").sort(sortByOrderKey);

		return sites.map((site) => {
			const buildings = places
				.filter((p) => p.type === "Building" && p.parent_id === site._id)
				.sort(sortByOrderKey);

			const buildingsWithFloors = buildings.map((building) => {
				const floors = places
					.filter((p) => p.type === "Floor" && p.parent_id === building._id)
					.sort(sortByOrderKey);
				return { building, floors };
			});

			return { site, buildings: buildingsWithFloors };
		});
	}, [places]);

	// Flatten hierarchy into options with indentation
	const flatOptions = useMemo((): FlatOption[] => {
		const options: FlatOption[] = [];

		for (const { site, buildings } of hierarchy) {
			// Site level
			options.push({
				id: site._id,
				label: site.name,
				type: "Site",
				name: site.name,
				indent: 0,
			});

			for (const { building, floors } of buildings) {
				// Building level
				options.push({
					id: building._id,
					label: `└─ ${building.name}`,
					type: "Building",
					name: building.name,
					indent: 1,
				});

				for (const floor of floors) {
					// Floor level
					options.push({
						id: floor._id,
						label: `    └─ ${floor.name}`,
						type: "Floor",
						name: floor.name,
						indent: 2,
					});
				}
			}
		}

		return options;
	}, [hierarchy]);

	// Create a map for quick lookup
	const optionMap = useMemo(() => {
		const map = new Map<string, FlatOption>();
		for (const option of flatOptions) {
			map.set(option.id, option);
		}
		return map;
	}, [flatOptions]);

	const handleChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
		const placeId = e.target.value;
		if (!placeId) return;

		const option = optionMap.get(placeId);
		if (option) {
			onSelect(placeId, option.type, option.name);
		}
	};

	return (
		<select
			id={id}
			value={selectedPlaceId ?? ""}
			onChange={handleChange}
			disabled={disabled}
			className={`w-full h-10 px-3 rounded-xl border border-input bg-background text-foreground text-sm focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 disabled:opacity-50 disabled:cursor-not-allowed ${className}`}
		>
			<option value="">{placeholder}</option>
			{flatOptions.map((option) => (
				<option key={option.id} value={option.id}>
					{option.label}
				</option>
			))}
		</select>
	);
}
