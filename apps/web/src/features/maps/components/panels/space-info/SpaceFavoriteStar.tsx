import { ConfirmModal } from "@/components";
import type { Space } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useUserFavorites } from "@/features/dashboard/hooks/useUserFavorites";
import { Star } from "lucide-react";
import { useState } from "react";

// Favorite-star toggle. Reads from useUserFavorites directly — no
// prop-drilling needed. Confirms before clobbering an existing favorite
// on a different space.
export function SpaceFavoriteStar({ space }: { space: Space }) {
	const { favorites, updateFavorites, isUpdating } = useUserFavorites();
	const [showConfirm, setShowConfirm] = useState(false);

	const currentFavorite = favorites?.spaceId;
	const isFavorite = currentFavorite === space._id;
	const hasOtherFavorite = !!currentFavorite && currentFavorite !== space._id;

	const setFavorite = () => {
		updateFavorites({ ...favorites, spaceId: space._id });
	};

	const clearFavorite = () => {
		updateFavorites({ ...favorites, spaceId: undefined });
	};

	const handleClick = () => {
		if (isFavorite) {
			clearFavorite();
		} else if (hasOtherFavorite) {
			setShowConfirm(true);
		} else {
			setFavorite();
		}
	};

	return (
		<>
			<button
				type="button"
				onClick={handleClick}
				disabled={isUpdating}
				className={cn(
					"p-1 rounded-lg transition-colors shrink-0",
					isFavorite
						? "text-orange-500 hover:bg-orange-50"
						: "text-gray-400 hover:text-orange-500 hover:bg-orange-50",
				)}
				aria-label={isFavorite ? "Remove favorite" : "Set as favorite space"}
				title={isFavorite ? "Remove favorite" : "Set as favorite space"}
			>
				<Star className="w-4 h-4" fill={isFavorite ? "currentColor" : "none"} />
			</button>
			<ConfirmModal
				isOpen={showConfirm}
				onClose={() => setShowConfirm(false)}
				onConfirm={() => {
					setFavorite();
					setShowConfirm(false);
				}}
				title="Change favorite space?"
				message={
					<p>
						You already have a favorite space set. Switch it to{" "}
						<strong>{space.label || space.name || "this space"}</strong>?
					</p>
				}
				confirmLabel="Change Favorite"
				cancelLabel="Cancel"
				variant="warning"
				isLoading={isUpdating}
			/>
		</>
	);
}
