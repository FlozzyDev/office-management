import { Input } from "@/components";
import type { SpaceGroup, SpaceType } from "@/lib/api";
import { LayoutGrid } from "lucide-react";
import { SpaceImageUpload } from "./SpaceImageUpload";

interface SpaceHeroDisplayProps {
	/** Space name (optional for nameless spaces) */
	name?: string;
	/** Space label (e.g., "D-042") */
	label?: string;
	/** Space group for display */
	group?: SpaceGroup;
	/** Space type for display */
	spaceType?: SpaceType;
	/** Space capacity */
	capacity?: number;
	/** Display mode */
	mode: "view" | "edit";
	/** Callback for name changes (edit mode only) */
	onNameChange?: (name: string) => void;
	/** Callback for label changes (edit mode only) */
	onLabelChange?: (label: string) => void;
	/** Space image URL */
	imageUrl?: string;
	/** Callback when image is uploaded */
	onImageUpload?: (file: File) => Promise<void>;
	/** Callback when image is removed */
	onImageRemove?: () => Promise<void>;
	/** Whether an image upload/remove is in progress */
	isImageLoading?: boolean;
}

/**
 * SpaceHeroDisplay - Hero section showing space icon, name, label, type, and capacity
 * Supports both view (read-only) and edit (editable inputs) modes
 */
export function SpaceHeroDisplay({
	name,
	label,
	group,
	spaceType,
	capacity,
	mode,
	onNameChange,
	onLabelChange,
	imageUrl,
	onImageUpload,
	onImageRemove,
	isImageLoading,
}: SpaceHeroDisplayProps) {
	const isEditable = mode === "edit";

	return (
		<div className="flex flex-col items-center text-center py-4">
			{/* Photo/Image section */}
			{imageUrl || isEditable ? (
				<div className="w-full max-w-[200px] mb-3">
					<SpaceImageUpload
						imageUrl={imageUrl}
						editable={isEditable}
						onUpload={onImageUpload}
						onRemove={onImageRemove}
						isLoading={isImageLoading}
						aspectClass="aspect-square"
					/>
				</div>
			) : (
				<div className="w-16 h-16 rounded-xl bg-muted flex items-center justify-center mb-3">
					<LayoutGrid className="w-8 h-8 text-muted-foreground" aria-hidden="true" />
				</div>
			)}

			{/* Name */}
			{isEditable ? (
				<Input
					value={name ?? ""}
					onChange={(e) => onNameChange?.(e.target.value)}
					placeholder="Enter space name..."
					className="text-center text-lg font-semibold border-none bg-transparent focus:ring-0 max-w-[200px] h-auto py-1"
				/>
			) : (
				name && <div className="text-lg font-semibold text-foreground">{name}</div>
			)}

			{/* Label */}
			{isEditable ? (
				<Input
					value={label ?? ""}
					onChange={(e) => onLabelChange?.(e.target.value)}
					placeholder="Label"
					className="text-center text-sm font-mono text-muted-foreground border-none bg-transparent focus:ring-0 max-w-[150px] mt-1 h-auto py-1"
				/>
			) : (
				label && <div className="text-sm font-mono text-muted-foreground mt-1">{label}</div>
			)}

			{/* Space group (read-only in both modes) */}
			{group && (
				<div className="flex items-center gap-1.5 mt-2">
					{group.color && (
						<span
							className="w-3 h-3 rounded-full border border-border"
							style={{ backgroundColor: group.color }}
						/>
					)}
					<span className="text-xs text-muted-foreground">{group.name}</span>
				</div>
			)}

			{/* Type (read-only in both modes) */}
			{spaceType && <span className="text-xs text-muted-foreground mt-2">{spaceType.name}</span>}

			{/* Capacity (view mode only - edit mode has it in a different section) */}
			{mode === "view" && capacity !== undefined && (
				<div className="flex items-center gap-2 mt-3">
					<span className="text-xs text-muted-foreground">
						{capacity === 1 ? "Capacity: 1 person" : `Recommended for up to ${capacity} people`}
					</span>
				</div>
			)}
		</div>
	);
}
