import type { IconTemplate, ObjectTemplate, SpaceType, SpaceVisualObject } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useMemo } from "react";
import { useEditorUIStore } from "../../store/editor-ui-store";
import {
	AreasContent,
	DesignCountersContent,
	DesignIconsContent,
	DesignLabelsContent,
	DesignObjectsContent,
	DesignStairsContent,
	FloorGenerateContent,
	FloorTextureContent,
	FloorUploadContent,
	SpaceGroupsContent,
	SpacesParkingContent,
	SpacesWorkspacesContent,
	WallsDoorsContent,
	WallsExteriorContent,
	WallsFillerContent,
	WallsInteriorContent,
	WallsWindowsContent,
} from "./function-content";

export interface FunctionContentProps {
	placeId: string;
	spaceTemplates: Map<string, SpaceVisualObject>;
	iconTemplates: Map<string, IconTemplate>;
	objectTemplates: Map<string, ObjectTemplate>;
	spaceTypes: SpaceType[];
	// Floorplan callbacks
	/** Current floorplan image URL (or null/undefined when none uploaded). Drives
	 *  the FloorUploadContent collapsed-vs-expanded UI state. */
	backgroundImageUrl?: string | null;
	onBackgroundImageUploaded?: (url: string, naturalWidth: number, naturalHeight: number) => void;
	onBackgroundImageRemoved?: () => void;
	// Picture scale and position (Upload tab) — pending until Save Map.
	onBackgroundScaleChange?: (scale: number) => void;
	onBackgroundOffsetChange?: (axis: "x" | "y", value: number) => void;
	backgroundImageTransform?: { x: number; y: number; scale: number } | null;
	// Texture callback + current value (drives selected styling in the picker).
	floorTextureKey?: string | null;
	onFloorTextureChange?: (key: string | null) => void;
	// Map rotation: the buttons live in the Upload sub-tab. `mapOrientation`
	// is the current view rotation in degrees; `onRotateMap` turns it a
	// quarter clockwise (90) or counter-clockwise (270).
	mapOrientation?: 0 | 90 | 180 | 270;
	onRotateMap?: (turn: 90 | 270) => void;
	// Persistent visibility toggles — both surface as buttons inside their
	// respective panels (FloorGenerateContent and FloorUploadContent) and
	// share state with the eye icons on the matching L1 tabs.
	floorVisible?: boolean;
	onToggleFloorVisibility?: () => void;
	floorplanVisible?: boolean;
	onToggleFloorplanVisibility?: () => void;
}

interface FunctionPanelProps extends FunctionContentProps {}

const CONTENT_MAP: Record<string, React.ComponentType<FunctionContentProps>> = {
	"floorplan:upload": FloorUploadContent,
	"walls:exterior": WallsExteriorContent,
	"walls:interior": WallsInteriorContent,
	"walls:doors": WallsDoorsContent,
	"walls:windows": WallsWindowsContent,
	"walls:filler": WallsFillerContent,
	"floor:generate": FloorGenerateContent,
	"floor:texture": FloorTextureContent,
	"areas:meeting-rooms": AreasContent,
	"areas:offices": AreasContent,
	"areas:area-of-interest": AreasContent,
	"spaces:workspaces": SpacesWorkspacesContent,
	"spaces:parking": SpacesParkingContent,
	"spaces:groups": SpaceGroupsContent,
	"design:icons": DesignIconsContent,
	"design:objects": DesignObjectsContent,
	"design:counters": DesignCountersContent,
	"design:stairs": DesignStairsContent,
	"design:labels": DesignLabelsContent,
};

/** Drop soft-deprecated templates from a template Map. */
function withoutDeprecated<T extends { deprecated?: boolean }>(
	templates: Map<string, T>,
): Map<string, T> {
	let hasDeprecated = false;
	for (const t of templates.values()) {
		if (t.deprecated) {
			hasDeprecated = true;
			break;
		}
	}
	if (!hasDeprecated) return templates;
	const filtered = new Map<string, T>();
	for (const [id, t] of templates) {
		if (!t.deprecated) filtered.set(id, t);
	}
	return filtered;
}

export function FunctionPanel(props: FunctionPanelProps) {
	const isEditMode = useEditorUIStore((s) => s.isEditMode);
	const activeL1 = useEditorUIStore((s) => s.activeL1);
	const activeL2 = useEditorUIStore((s) => s.activeL2);

	// SINGLE deprecation filter for every palette: soft-deprecated templates
	// (removed default art kept alive for existing placements) never appear
	// as placement options. The canvas renderers receive the UNfiltered maps
	// separately, so placed instances keep rendering.
	const spaceTemplates = useMemo(
		() => withoutDeprecated(props.spaceTemplates),
		[props.spaceTemplates],
	);
	const iconTemplates = useMemo(
		() => withoutDeprecated(props.iconTemplates),
		[props.iconTemplates],
	);
	const objectTemplates = useMemo(
		() => withoutDeprecated(props.objectTemplates),
		[props.objectTemplates],
	);

	if (!isEditMode) return null;

	const key = `${activeL1}:${activeL2}`;
	const ContentComponent = CONTENT_MAP[key];

	if (!ContentComponent) return null;

	return (
		<div
			data-testid="function-panel"
			className={cn(
				// No absolute positioning — the parent flex column owns layout.
				// Width and overflow stay so tabs with lots of content (e.g. the
				// icon picker) scroll within the parent's max-height.
				"bg-white/90 backdrop-blur-md border border-gray-100 rounded-2xl shadow-lg shadow-black/5 w-[19.5rem] overflow-y-auto transition-all duration-200",
				// min-h-0 lets the panel shrink inside the flex parent so its
				// own overflow-y-auto can take over instead of pushing siblings.
				"min-h-0",
			)}
		>
			<ContentComponent
				{...props}
				spaceTemplates={spaceTemplates}
				iconTemplates={iconTemplates}
				objectTemplates={objectTemplates}
			/>
		</div>
	);
}
