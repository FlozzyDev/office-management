import { create } from "zustand";
import { getDraft } from "./map-draft-store";

// ── L1 / L2 Tab Types ──────────────────────────────────────────────────

export type L1Tab = "floorplan" | "walls" | "floor" | "areas" | "spaces" | "design";

export type FloorplanL2 = "upload";
export type WallsL2 = "exterior" | "interior" | "doors" | "windows" | "filler";
export type FloorL2 = "generate" | "texture";
export type AreasL2 = "meeting-rooms" | "offices" | "area-of-interest";
export type SpacesL2 = "workspaces" | "parking" | "groups";
export type DesignL2 = "icons" | "objects" | "counters" | "stairs" | "labels";

export type L2Tab = FloorplanL2 | WallsL2 | FloorL2 | AreasL2 | SpacesL2 | DesignL2;

export interface L2TabDef {
	id: L2Tab;
	label: string;
}

// L1 tab id stays "floorplan" for routing/spec compatibility — only the
// display label was renamed to "MAP" since the tab now also owns the
// master map orientation rotate buttons (in the Upload sub-tab).
export const L1_TABS: { id: L1Tab; label: string; icon: string }[] = [
	{ id: "floorplan", label: "MAP", icon: "floorplan" },
	{ id: "walls", label: "WALLS", icon: "walls" },
	{ id: "floor", label: "FLOOR", icon: "floor" },
	{ id: "areas", label: "AREAS", icon: "areas" },
	{ id: "spaces", label: "SPACES", icon: "spaces" },
	{ id: "design", label: "DESIGN", icon: "design" },
];

export const L2_TABS: Record<L1Tab, L2TabDef[]> = {
	floorplan: [{ id: "upload", label: "Upload" }],
	walls: [
		{ id: "exterior", label: "Exterior" },
		{ id: "interior", label: "Interior" },
		{ id: "doors", label: "Doors" },
		{ id: "windows", label: "Windows" },
		{ id: "filler", label: "Filler" },
	],
	// Texture first — once a floor exists it's the higher-traffic sub-tab
	// (and the default when clicking FLOOR). Until the floor is generated,
	// Texture is disabled (L2Tabs) and setActiveL1 falls back to Generate.
	floor: [
		{ id: "texture", label: "Texture" },
		{ id: "generate", label: "Generate" },
	],
	areas: [
		{ id: "meeting-rooms", label: "Meeting Rooms" },
		{ id: "offices", label: "Offices" },
		{ id: "area-of-interest", label: "Area of Interest" },
	],
	spaces: [
		{ id: "workspaces", label: "Workspaces" },
		{ id: "parking", label: "Parking Spaces" },
		{ id: "groups", label: "Groups" },
	],
	design: [
		{ id: "icons", label: "Icons" },
		{ id: "objects", label: "Objects" },
		{ id: "counters", label: "Counters" },
		{ id: "stairs", label: "Stairs" },
		{ id: "labels", label: "Labels" },
	],
};

// ── Store ───────────────────────────────────────────────────────────────

interface EditorUIState {
	isEditMode: boolean;
	activeL1: L1Tab;
	activeL2: L2Tab;
	/**
	 * Whether the modern EditSpacePanel (Details / Assignments / QR /
	 * Integrations tabs) is open in the right rail. Driven by the cog button
	 * inside SpaceInfo and the viewer-mode "e" hotkey. Lives on the store
	 * (not local component state) so the hotkey at the page level can toggle
	 * it without prop drilling.
	 */
	isSpaceEditPanelOpen: boolean;

	enterEditMode: () => void;
	exitEditMode: () => void;
	setActiveL1: (tab: L1Tab) => void;
	setActiveL2: (tab: L2Tab) => void;
	/** Set L1 and L2 atomically (one store update, fires tab effects once) */
	setActive: (l1: L1Tab, l2: L2Tab) => void;
	openSpaceEditPanel: () => void;
	closeSpaceEditPanel: () => void;
	reset: () => void;
}

const DEFAULT_L1: L1Tab = "floorplan";
const DEFAULT_L2: L2Tab = "upload";

/** True once the draft has a floor polygon. */
export function hasGeneratedFloor(): boolean {
	return (getDraft().floorPolygon?.length ?? 0) >= 3;
}

/** Default L2 when an L1 tab is activated. Normally the first tab; Floor is
 * special — Texture leads the row (higher traffic) but is meaningless until
 * a floor exists, so pre-generation Floor opens on Generate instead. */
export function defaultL2For(tab: L1Tab): L2Tab {
	if (tab === "floor" && !hasGeneratedFloor()) return "generate";
	return L2_TABS[tab][0].id;
}

export const useEditorUIStore = create<EditorUIState>((set) => ({
	isEditMode: false,
	activeL1: DEFAULT_L1,
	activeL2: DEFAULT_L2,
	isSpaceEditPanelOpen: false,

	enterEditMode: () =>
		set({
			isEditMode: true,
			activeL1: DEFAULT_L1,
			activeL2: DEFAULT_L2,
			// Edit mode owns its own panel chrome — close the viewer-mode
			// EditSpacePanel so the two never stack.
			isSpaceEditPanelOpen: false,
		}),

	exitEditMode: () =>
		set({
			isEditMode: false,
		}),

	setActiveL1: (tab) =>
		set({
			activeL1: tab,
			activeL2: defaultL2For(tab),
		}),

	setActiveL2: (tab) =>
		set({
			activeL2: tab,
		}),

	setActive: (l1, l2) =>
		set({
			activeL1: l1,
			activeL2: l2,
		}),

	openSpaceEditPanel: () => set({ isSpaceEditPanelOpen: true }),
	closeSpaceEditPanel: () => set({ isSpaceEditPanelOpen: false }),

	reset: () =>
		set({
			isEditMode: false,
			activeL1: DEFAULT_L1,
			activeL2: DEFAULT_L2,
			isSpaceEditPanelOpen: false,
		}),
}));
