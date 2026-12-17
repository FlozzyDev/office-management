import { useQuery } from "@tanstack/react-query";
import { Check } from "lucide-react";
import { avatarPresetsApi } from "@/lib/api";
import { cn } from "@/lib/utils";

interface DefaultAvatarGalleryProps {
	/** Currently selected presetId (highlights its tile). */
	selectedPresetId?: string | null;
	onSelect: (presetId: string) => void;
	/** Disable interaction while a mutation is in flight. */
	disabled?: boolean;
}

/** The library has 20 entries; the skeleton keeps the modal's height stable while it loads. */
const SKELETON_TILES = Array.from({ length: 20 }, (_, i) => i);

/**
 * 5×4 grid of the built-in avatar presets, fetched from the API so web and
 * mobile render the same library. Cozy, warm tile style: rounded squares with
 * hover lift and a sage-green ring on the active tile.
 */
export function DefaultAvatarGallery({
	selectedPresetId,
	onSelect,
	disabled = false,
}: DefaultAvatarGalleryProps) {
	const presets = useQuery({
		queryKey: ["avatar-presets"],
		queryFn: avatarPresetsApi.list,
		staleTime: Number.POSITIVE_INFINITY,
	});

	if (presets.isError) {
		return (
			<p className="text-sm text-muted-foreground">
				Couldn't load the default avatars. Try again in a moment.
			</p>
		);
	}

	return (
		<div aria-label="Choose a default avatar" className="grid grid-cols-5 gap-2.5 sm:gap-3">
			{presets.data
				? presets.data.map((avatar) => {
						const isSelected = selectedPresetId === avatar.id;
						return (
							<button
								key={avatar.id}
								type="button"
								aria-pressed={isSelected}
								aria-label={avatar.label}
								disabled={disabled}
								onClick={() => onSelect(avatar.id)}
								className={cn(
									"group relative aspect-square rounded-xl overflow-hidden bg-pop-50/40",
									"transition-all duration-150",
									"focus:outline-none focus-visible:ring-2 focus-visible:ring-pop-500/40",
									"disabled:opacity-50 disabled:cursor-not-allowed",
									!disabled && "hover:scale-105 cursor-pointer",
									isSelected
										? "ring-2 ring-pop-500 ring-offset-2 ring-offset-card shadow-md shadow-pop-500/20"
										: "ring-1 ring-gray-100 hover:ring-pop-300",
								)}
							>
								<img
									src={avatar.url}
									crossOrigin="anonymous"
									alt={avatar.label}
									className="w-full h-full object-cover"
									loading="lazy"
								/>
								{isSelected && (
									<div className="absolute top-1 right-1 w-5 h-5 rounded-full bg-pop-500 text-white flex items-center justify-center shadow-sm">
										<Check className="w-3 h-3" aria-hidden="true" />
									</div>
								)}
							</button>
						);
					})
				: SKELETON_TILES.map((i) => (
						<div
							key={i}
							aria-hidden="true"
							className="aspect-square rounded-xl bg-pop-50/60 ring-1 ring-gray-100 animate-pulse"
						/>
					))}
		</div>
	);
}
