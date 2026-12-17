import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Input } from "@/components";
import { spacesApi } from "@/lib/api";
import type { SpaceType } from "@/lib/api";
import { generateNextLabels, generateDefaultName } from "../../utils/labelGeneration";

interface BulkCreationPreview {
	label: string;
	name: string;
}

interface BulkCreationSectionProps {
	floorId: string;
	selectedSpaceType: SpaceType | undefined;
	quantity: number;
	onQuantityChange: (quantity: number) => void;
}

/**
 * BulkCreationSection - Quantity selector with auto-generated label preview
 * Labels are generated using SpaceType.prefix and gap-filling
 */
export function BulkCreationSection({
	floorId,
	selectedSpaceType,
	quantity,
	onQuantityChange,
}: BulkCreationSectionProps) {
	// Fetch existing spaces for gap-filling
	const { data: existingSpaces = [] } = useQuery({
		queryKey: ["spaces", floorId],
		queryFn: () => spacesApi.listByPlace(floorId),
	});

	// Generate preview labels
	const preview = useMemo<BulkCreationPreview[]>(() => {
		if (!selectedSpaceType) return [];

		const labels = generateNextLabels(selectedSpaceType, existingSpaces, quantity);
		return labels.map((label) => ({
			label,
			name: generateDefaultName(label, selectedSpaceType),
		}));
	}, [selectedSpaceType, existingSpaces, quantity]);

	const handleQuantityChange = (value: string) => {
		const numValue = Number.parseInt(value, 10);
		if (value === "") {
			onQuantityChange(1);
		} else if (numValue >= 1 && numValue <= 100) {
			onQuantityChange(numValue);
		}
	};

	if (!selectedSpaceType) {
		return (
			<div className="text-sm text-muted-foreground py-4 text-center">
				Select a space type to configure bulk creation
			</div>
		);
	}

	return (
		<div className="space-y-4">
			{/* Quantity input */}
			<div>
				<label
					htmlFor="bulkQuantity"
					className="block text-sm font-medium text-muted-foreground mb-1"
				>
					Number of Spaces
				</label>
				<Input
					id="bulkQuantity"
					type="number"
					min={1}
					max={100}
					value={quantity.toString()}
					onChange={(e) => handleQuantityChange(e.target.value)}
					className="w-24 text-sm"
				/>
				<p className="text-xs text-muted-foreground/70 mt-1">Create up to 100 spaces at once</p>
			</div>

			{/* Preview */}
			<div>
				<span className="block text-sm font-medium text-muted-foreground mb-2">Preview</span>
				<div className="bg-muted/50 rounded-xl p-3 max-h-40 overflow-y-auto">
					{preview.length === 0 ? (
						<p className="text-xs text-muted-foreground">No preview available</p>
					) : (
						<div className="space-y-1">
							{preview.slice(0, 10).map((item) => (
								<div key={item.label} className="flex items-center gap-3 text-sm">
									<span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded">
										{item.label}
									</span>
									<span className="text-muted-foreground">{item.name}</span>
								</div>
							))}
							{preview.length > 10 && (
								<p className="text-xs text-muted-foreground pt-1">
									... and {preview.length - 10} more
								</p>
							)}
						</div>
					)}
				</div>
			</div>

			{/* Label format info */}
			<div className="text-xs text-muted-foreground bg-blue-50 rounded-lg p-3">
				<strong>Label format:</strong> {selectedSpaceType.prefix}XX
				<br />
				Labels are auto-generated and floor-scoped. Gaps are filled automatically.
			</div>
		</div>
	);
}

export type { BulkCreationPreview };
