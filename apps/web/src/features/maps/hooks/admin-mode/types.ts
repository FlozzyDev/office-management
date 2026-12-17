/**
 * Shared types for admin-mode sub-hooks.
 */

import type {
	IconTemplate,
	LayoutPosition,
	ObjectTemplate,
	Space,
	SpaceType,
	SpaceVisualObject,
} from "@/lib/api";
import type { DuplicateEntityData, IconInstance, LabelInstance, ObjectInstance } from "../../types";
import type { AlignDirection, ItemBounds } from "../../utils";

export type { AlignDirection, ItemBounds, DuplicateEntityData };

export interface UseAdminModeParams {
	placeId: string | undefined;
	spaces: Space[];
	spaceVisuals: Array<{
		spaceId: string;
		x: number;
		y: number;
		width?: number;
		height?: number;
		rotation?: number;
		templateId?: string;
		labelOffset?: { dx: number; dy: number };
	}>;
	icons: IconInstance[];
	objects: ObjectInstance[];
	labels: LabelInstance[];
	defaultLayout:
		| {
				_id: string;
				positions?: Record<string, LayoutPosition>;
		  }
		| undefined;
	spaceTypes: SpaceType[];
	spaceTemplates: Map<string, SpaceVisualObject>;
	iconTemplates: Map<string, IconTemplate>;
	objectTemplates: Map<string, ObjectTemplate>;
	selectedItemIds: string[];
	selectedItemType: "space" | "icon" | "object" | "filler" | "label" | null;
	setSelectedItemIds: React.Dispatch<React.SetStateAction<string[]>>;
	setSelectedItemType: React.Dispatch<
		React.SetStateAction<"space" | "icon" | "object" | "filler" | "label" | null>
	>;
	selectedVisualId: string | null;
	setSelectedVisualId: (id: string | null) => void;
	bumpPreviewVersion: () => void;
	// Trace data
	/** Enter-to-edit: opens the inline label editor on the canvas (delegates
	 * to PixiMapCanvasRef.openLabelEditor). Returns false when unresolvable. */
	openLabelEditor?: (target: { parentKind: "space" | "icon" | "free"; id: string }) => boolean;
}
