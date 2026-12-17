/**
 * Per-feature help content for the FeatureHelpCard.
 *
 * Each entry is a short, COZY1.0-toned explanation of a single editor
 * feature. Title is the feature name as it appears on the panel header,
 * body is 1–2 sentences explaining what the feature does and how to use
 * it. No CTAs — the card has a single "Got It" button that closes it.
 * Entries can attach a looping `demo` component (a CSS-animated SVG)
 * rendered between the body and the hotkey list.
 */

import type { ComponentType } from "react";
import { AreaDrawDemo } from "./AreaDrawDemo";
import { AreaFillDemo } from "./AreaFillDemo";
import { DesignIconsDemo, DesignLabelsDemo, DesignObjectsDemo } from "./DesignToolDemos";
import { FloorGenerateDemo, FloorTextureDemo } from "./FloorToolDemos";
import { UploadFloorplanDemo } from "./UploadFloorplanDemo";
import {
	DoorsDemo,
	ExteriorWallsDemo,
	InteriorWallsDemo,
	WallFillerDemo,
	WindowsDemo,
} from "./WallToolDemos";

export type HelpId =
	| "upload-floorplan"
	| "exterior-walls"
	| "interior-walls"
	| "doors"
	| "windows"
	| "wall-filler"
	| "generate-floor"
	| "floor-material"
	| "areas-fill-tool"
	| "areas-draw-tool"
	| "spaces-desks"
	| "design-icons"
	| "design-objects"
	| "design-labels";

export interface HotkeyHint {
	key: string;
	description: string;
}

export interface HelpEntry {
	title: string;
	body: string;
	/** Substring of `body` rendered underlined — call out the one critical
	 * instruction (e.g. "close the shape to finish"). Must appear verbatim
	 * in `body` or it renders plain. */
	bodyEmphasis?: string;
	/** Optional hotkey list rendered in a "Tools" section under the body. */
	hotkeys?: HotkeyHint[];
	/** Optional looping demo animation (SVG),
	 * rendered between the body and the hotkey list. */
	demo?: ComponentType;
}

export const FEATURE_HELP: Record<HelpId, HelpEntry> = {
	"upload-floorplan": {
		title: "Upload Floorplan",
		body: "Drop in an image of your existing floor plan to use as a tracing reference. The image sits behind everything else and you can hide it any time once your walls are drawn.",
		demo: UploadFloorplanDemo,
	},
	"exterior-walls": {
		title: "Exterior Walls",
		body: "Trace the building's outer boundary by clicking to place vertices, then close the shape to finish.",
		bodyEmphasis: "close the shape to finish",
		hotkeys: [
			{ key: "1", description: "Select tool" },
			{ key: "2", description: "Pen tool" },
		],
		demo: ExteriorWallsDemo,
	},
	"interior-walls": {
		title: "Interior Walls",
		body: "Add walls inside your building to separate rooms and hallways. Close off at least one full room — its walls can be a mix of interior and exterior.",
		bodyEmphasis: "Close off at least one full room",
		hotkeys: [
			{ key: "1", description: "Select tool" },
			{ key: "2", description: "Pen tool" },
		],
		demo: InteriorWallsDemo,
	},
	doors: {
		title: "Doors",
		body: "Place doors along any wall to mark openings. Drag to reposition them, and they'll snap to the nearest wall segment.",
		hotkeys: [
			{ key: "1", description: "Select tool" },
			{ key: "4", description: "Door tool" },
		],
		demo: DoorsDemo,
	},
	windows: {
		title: "Windows",
		body: "Click on a wall to anchor a window, then drag along the wall to set its length. Release to place it — the window sits centered on the wall.",
		hotkeys: [
			{ key: "1", description: "Select tool" },
			{ key: "W", description: "Window tool" },
		],
		demo: WindowsDemo,
	},
	"wall-filler": {
		title: "Wall Filler",
		body: "Patch gaps with wall-colored shapes. Click to place vertices and close the shape — the filler always matches your wall color, so it blends right in. Purely decorative.",
		hotkeys: [
			{ key: "1", description: "Select tool" },
			{ key: "2", description: "Pen tool" },
		],
		demo: WallFillerDemo,
	},
	"generate-floor": {
		title: "Generate Floor",
		body: "Once your exterior walls form a closed shape, the floor fills in automatically. Use the Hide button to peek at the floorplan underneath without removing the floor.",
		demo: FloorGenerateDemo,
	},
	"floor-material": {
		title: "Floor Material",
		body: "Pick a texture for your floor — wood, concrete, carpet, and more. The material is purely visual and applies across the entire floor at once.",
		demo: FloorTextureDemo,
	},
	"areas-fill-tool": {
		title: "Fill Tool",
		body: "Click anywhere inside a wall-enclosed region and the area fills to its boundaries automatically. Fastest way to define rooms once your walls are in place.",
		demo: AreaFillDemo,
	},
	"areas-draw-tool": {
		title: "Draw Tool",
		body: "Place vertices one by one to outline a custom area. Use this when a room isn't fully enclosed by walls or you want a shape that doesn't follow the wall boundary.",
		demo: AreaDrawDemo,
	},
	"spaces-desks": {
		title: "Desks",
		body: "Drag a desk template onto the map to place a bookable workspace. Each desk becomes its own reservable space — rotate, resize, and label them after placing.",
	},
	"design-icons": {
		title: "Icons",
		body: "Drop icons onto the map to mark amenities like restrooms, kitchens, and exits. Icons are visual hints — they don't affect bookings or layout logic.",
		demo: DesignIconsDemo,
	},
	"design-objects": {
		title: "Objects",
		body: "Add furniture and decor like plants, sofas, and tables to bring the space to life. Objects are decorative only and don't change how the map functions.",
		demo: DesignObjectsDemo,
	},
	"design-labels": {
		title: "Labels",
		body: "Click anywhere on the map and start typing to drop a text label — handy for naming zones like “Sales Wing” or “Quiet Area.” Drag labels to reposition, nudge with arrow keys, and adjust size and color once selected. Double-click a label to edit its text.",
		demo: DesignLabelsDemo,
	},
};
