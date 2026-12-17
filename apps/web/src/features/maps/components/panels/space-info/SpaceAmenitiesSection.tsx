import { useAmenities } from "@/hooks/useAmenities";

export function SpaceAmenitiesSection({ amenityIds }: { amenityIds: string[] | undefined }) {
	const { amenities } = useAmenities();
	if (!amenityIds || amenityIds.length === 0) return null;

	const names = amenityIds
		.map((id) => amenities.find((a) => a._id === id)?.name)
		.filter((n): n is string => !!n);

	if (names.length === 0) return null;

	return (
		<div className="border-t border-gray-100 pt-4">
			<h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider mb-3">
				Amenities
			</h4>
			<div className="flex flex-wrap gap-1.5">
				{names.map((name) => (
					<span key={name} className="px-2.5 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700">
						{name}
					</span>
				))}
			</div>
		</div>
	);
}
