import type { CreatePlaceRequest } from "@/lib/api";
import type { CardMode } from "@/types/card";
import { create } from "zustand";

export type SidebarTab = "places" | "spaces";
export type Tier2Tab = "types" | "amenities" | "groups";
export type DragType = "amenity" | "group" | null;
export type FilterCategory = "types" | "amenities" | "groups" | null;
export type DetailPanelType = "place" | "space" | "space-type" | "amenity" | "tag" | null;

interface PlacesUIState {
	// ============================================
	// SIDEBAR NAVIGATION
	// ============================================
	activeTab: SidebarTab;
	setActiveTab: (tab: SidebarTab) => void;

	tier2Tab: Tier2Tab;
	setTier2Tab: (tab: Tier2Tab) => void;

	selectedFloorId: string | null;
	setSelectedFloorId: (floorId: string | null) => void;

	// ============================================
	// PLACE SELECTION (single select for places)
	// ============================================
	selectedPlaceId: string | null;
	setSelectedPlaceId: (id: string | null) => void;

	// ============================================
	// SPACE SELECTION (multi-select for spaces)
	// ============================================
	selectedSpaceIds: string[];
	selectedSpaceTypeId: string | null; // Track the type of selected spaces (single-type constraint)
	lastClickedSpaceId: string | null;
	selectSpace: (id: string, multiSelect?: boolean, spaceTypeId?: string) => void;
	selectSpaceRange: (fromId: string, toId: string, allIds: string[], spaceTypeId?: string) => void;
	selectAllSpaces: (ids: string[], spaceTypeId?: string) => void;
	clearSpaceSelection: () => void;
	toggleSpaceSelection: (id: string, spaceTypeId?: string) => void;

	// ============================================
	// CARD DISPLAY MODES (per-space)
	// ============================================
	defaultCardMode: CardMode;
	spaceCardModes: Record<string, CardMode>;
	setDefaultCardMode: (mode: CardMode) => void;
	setSelectedCardsMode: (mode: CardMode) => void;
	getSpaceCardMode: (spaceId: string) => CardMode;

	// ============================================
	// FILTER MODE (Phase 2 pattern)
	// ============================================
	isFilterMode: boolean;
	filterCategory: FilterCategory;
	selectedFilterIds: string[];
	enterFilterMode: (category: "types" | "amenities" | "groups") => void;
	selectFilter: (id: string) => void;
	clearFilter: () => void;

	// ============================================
	// DRAG STATE
	// ============================================
	isDragging: boolean;
	dragType: DragType;
	dragItemId: string | null;
	dragItemName: string | null;
	setDragState: (
		isDragging: boolean,
		type?: DragType,
		itemId?: string | null,
		itemName?: string | null,
	) => void;

	// ============================================
	// SEARCH
	// ============================================
	searchQuery: string;
	setSearchQuery: (query: string) => void;

	// ============================================
	// DETAIL PANEL
	// ============================================
	detailPanelType: DetailPanelType;
	detailPanelId: string | null;
	setDetailPanel: (type: DetailPanelType, id: string | null) => void;
	openPlaceDetail: (placeId: string) => void;
	openSpaceDetail: (spaceId: string) => void;
	openSpaceTypeDetail: (typeId: string) => void;
	openAmenityDetail: (amenityId: string) => void;
	openTagDetail: (groupId: string) => void;
	closeDetailPanel: () => void;

	// ============================================
	// SORT ORDER (null = use default/alphabetical)
	// ============================================
	spaceOrder: string[] | null;
	setSpaceOrder: (order: string[] | null) => void;
	resetSpaceOrder: () => void;

	// ============================================
	// ANIMATION STATE (for yellow node animation)
	// ============================================
	isAnimating: boolean;
	animationKey: number;
	triggerAnimation: () => void;
	stopAnimation: () => void;

	// ============================================
	// CANVAS STATE
	// ============================================
	gridSize: number;
	setGridSize: (size: number) => void;
	adjustGridSize: (delta: number) => void;

	// ============================================
	// CREATE MODAL STATE
	// ============================================
	isCreatePlaceModalOpen: boolean;
	isCreateSpaceModalOpen: boolean;
	createPlaceDefaults: {
		type: CreatePlaceRequest["type"];
		parentId: string | null;
	};
	openCreatePlaceModal: (type?: CreatePlaceRequest["type"], parentId?: string | null) => void;
	closeCreatePlaceModal: () => void;
	openCreateSpaceModal: () => void;
	closeCreateSpaceModal: () => void;

	// Reset all state to defaults (called on page mount)
	reset: () => void;
}

export const usePlacesUIStore = create<PlacesUIState>()((set, get) => ({
	// ============================================
	// SIDEBAR NAVIGATION
	// ============================================
	activeTab: "places",
	setActiveTab: (activeTab) => set({ activeTab }),

	tier2Tab: "types",
	setTier2Tab: (tier2Tab) => set({ tier2Tab }),

	selectedFloorId: null,
	setSelectedFloorId: (selectedFloorId) => {
		// Clear filter when floor changes
		set({
			selectedFloorId,
			isFilterMode: false,
			filterCategory: null,
			selectedFilterIds: [],
		});
	},

	// ============================================
	// PLACE SELECTION
	// ============================================
	selectedPlaceId: null,
	setSelectedPlaceId: (selectedPlaceId) => {
		// Clear space selection when place changes
		set({
			selectedPlaceId,
			selectedSpaceIds: [],
			selectedSpaceTypeId: null,
			lastClickedSpaceId: null,
		});
	},

	// ============================================
	// SPACE SELECTION
	// ============================================
	selectedSpaceIds: [],
	selectedSpaceTypeId: null,
	lastClickedSpaceId: null,
	selectSpace: (id, multiSelect, spaceTypeId) => {
		const isMultiSelect = multiSelect ?? false;
		const state = get();

		if (isMultiSelect) {
			// Multi-select: check type compatibility
			if (state.selectedSpaceIds.length > 0 && state.selectedSpaceTypeId) {
				if (spaceTypeId && spaceTypeId !== state.selectedSpaceTypeId) {
					// Different type - clear and start fresh with new type
					set({
						selectedSpaceIds: [id],
						selectedSpaceTypeId: spaceTypeId,
						lastClickedSpaceId: id,
					});
					return;
				}
			}

			// Same type or first selection - toggle in selection
			const current = state.selectedSpaceIds;
			if (current.includes(id)) {
				const newSelection = current.filter((sid) => sid !== id);
				set({
					selectedSpaceIds: newSelection,
					selectedSpaceTypeId: newSelection.length > 0 ? state.selectedSpaceTypeId : null,
					lastClickedSpaceId: id,
				});
			} else {
				set({
					selectedSpaceIds: [...current, id],
					selectedSpaceTypeId: spaceTypeId ?? state.selectedSpaceTypeId,
					lastClickedSpaceId: id,
				});
			}
		} else {
			// Single select - always replaces selection
			set({
				selectedSpaceIds: [id],
				selectedSpaceTypeId: spaceTypeId ?? null,
				lastClickedSpaceId: id,
			});
		}
	},
	selectSpaceRange: (fromId, toId, allIds, spaceTypeId) => {
		const fromIndex = allIds.indexOf(fromId);
		const toIndex = allIds.indexOf(toId);
		if (fromIndex === -1 || toIndex === -1) return;

		const start = Math.min(fromIndex, toIndex);
		const end = Math.max(fromIndex, toIndex);
		const rangeIds = allIds.slice(start, end + 1);

		set({
			selectedSpaceIds: rangeIds,
			selectedSpaceTypeId: spaceTypeId ?? get().selectedSpaceTypeId,
			lastClickedSpaceId: toId,
		});
	},
	selectAllSpaces: (ids, spaceTypeId) =>
		set({
			selectedSpaceIds: ids,
			selectedSpaceTypeId: spaceTypeId ?? get().selectedSpaceTypeId,
		}),
	clearSpaceSelection: () =>
		set({
			selectedSpaceIds: [],
			selectedSpaceTypeId: null,
			lastClickedSpaceId: null,
		}),
	toggleSpaceSelection: (id, spaceTypeId) => {
		const state = get();
		const current = state.selectedSpaceIds;

		if (current.includes(id)) {
			const newSelection = current.filter((sid) => sid !== id);
			set({
				selectedSpaceIds: newSelection,
				selectedSpaceTypeId: newSelection.length > 0 ? state.selectedSpaceTypeId : null,
			});
		} else {
			// Check type compatibility before adding
			if (
				current.length > 0 &&
				state.selectedSpaceTypeId &&
				spaceTypeId !== state.selectedSpaceTypeId
			) {
				// Different type - start fresh
				set({
					selectedSpaceIds: [id],
					selectedSpaceTypeId: spaceTypeId ?? null,
				});
			} else {
				set({
					selectedSpaceIds: [...current, id],
					selectedSpaceTypeId: spaceTypeId ?? state.selectedSpaceTypeId,
				});
			}
		}
	},

	// ============================================
	// CARD DISPLAY MODES
	// ============================================
	defaultCardMode: "mini",
	spaceCardModes: {},
	setDefaultCardMode: (defaultCardMode) => set({ defaultCardMode }),
	setSelectedCardsMode: (mode) => {
		const { selectedSpaceIds, spaceCardModes } = get();
		if (selectedSpaceIds.length === 0) return;

		const newModes = { ...spaceCardModes };
		for (const spaceId of selectedSpaceIds) {
			newModes[spaceId] = mode;
		}
		set({ spaceCardModes: newModes });
	},
	getSpaceCardMode: (spaceId) => {
		const { spaceCardModes, defaultCardMode } = get();
		return spaceCardModes[spaceId] ?? defaultCardMode;
	},

	// ============================================
	// FILTER MODE
	// ============================================
	isFilterMode: false,
	filterCategory: null,
	selectedFilterIds: [],
	enterFilterMode: (category) =>
		set({
			isFilterMode: true,
			filterCategory: category,
			selectedFilterIds: [],
		}),
	selectFilter: (id) => {
		const { selectedFilterIds, filterCategory } = get();

		// For types: single-select (space has one type)
		if (filterCategory === "types") {
			if (selectedFilterIds.includes(id)) {
				set({ selectedFilterIds: [] });
			} else {
				set({ selectedFilterIds: [id] });
			}
			return;
		}

		// For amenities and groups: multi-select (toggle in array)
		if (selectedFilterIds.includes(id)) {
			set({ selectedFilterIds: selectedFilterIds.filter((fid) => fid !== id) });
		} else {
			set({ selectedFilterIds: [...selectedFilterIds, id] });
		}
	},
	clearFilter: () =>
		set({
			isFilterMode: false,
			filterCategory: null,
			selectedFilterIds: [],
		}),

	// ============================================
	// DRAG STATE
	// ============================================
	isDragging: false,
	dragType: null,
	dragItemId: null,
	dragItemName: null,
	setDragState: (isDragging, type = null, itemId = null, itemName = null) =>
		set({
			isDragging,
			dragType: type,
			dragItemId: itemId,
			dragItemName: itemName,
		}),

	// ============================================
	// SEARCH
	// ============================================
	searchQuery: "",
	setSearchQuery: (searchQuery) => set({ searchQuery }),

	// ============================================
	// DETAIL PANEL
	// ============================================
	detailPanelType: null,
	detailPanelId: null,
	setDetailPanel: (type, id) => set({ detailPanelType: type, detailPanelId: id }),
	openPlaceDetail: (placeId) => set({ detailPanelType: "place", detailPanelId: placeId }),
	openSpaceDetail: (spaceId) => set({ detailPanelType: "space", detailPanelId: spaceId }),
	openSpaceTypeDetail: (typeId) =>
		// Clear space selection when opening type detail
		set({
			detailPanelType: "space-type",
			detailPanelId: typeId,
			selectedSpaceIds: [],
			selectedSpaceTypeId: null,
			lastClickedSpaceId: null,
		}),
	openAmenityDetail: (amenityId) =>
		// Clear space selection when opening amenity detail
		set({
			detailPanelType: "amenity",
			detailPanelId: amenityId,
			selectedSpaceIds: [],
			selectedSpaceTypeId: null,
			lastClickedSpaceId: null,
		}),
	openTagDetail: (groupId) =>
		// Clear space selection when opening tag detail
		set({
			detailPanelType: "tag",
			detailPanelId: groupId,
			selectedSpaceIds: [],
			selectedSpaceTypeId: null,
			lastClickedSpaceId: null,
		}),
	closeDetailPanel: () => set({ detailPanelType: null, detailPanelId: null }),

	// ============================================
	// SORT ORDER
	// ============================================
	spaceOrder: null,
	setSpaceOrder: (spaceOrder) => set({ spaceOrder }),
	resetSpaceOrder: () => set({ spaceOrder: null }),

	// ============================================
	// ANIMATION STATE
	// ============================================
	isAnimating: false,
	animationKey: 0,
	triggerAnimation: () =>
		set((state) => ({
			isAnimating: true,
			animationKey: state.animationKey + 1,
		})),
	stopAnimation: () => set({ isAnimating: false }),

	// ============================================
	// CANVAS STATE
	// ============================================
	gridSize: 20,
	setGridSize: (gridSize) => set({ gridSize }),
	adjustGridSize: (delta) => {
		const { gridSize } = get();
		const newSize = Math.max(12, Math.min(32, gridSize + delta));
		set({ gridSize: newSize });
	},

	// ============================================
	// CREATE MODAL STATE
	// ============================================
	isCreatePlaceModalOpen: false,
	isCreateSpaceModalOpen: false,
	createPlaceDefaults: { type: "Site", parentId: null },
	openCreatePlaceModal: (type = "Site", parentId = null) =>
		set({
			isCreatePlaceModalOpen: true,
			createPlaceDefaults: { type, parentId },
		}),
	closeCreatePlaceModal: () => set({ isCreatePlaceModalOpen: false }),
	openCreateSpaceModal: () => set({ isCreateSpaceModalOpen: true }),
	closeCreateSpaceModal: () => set({ isCreateSpaceModalOpen: false }),

	// ============================================
	// RESET - Called on page mount
	// ============================================
	reset: () =>
		set({
			// Navigation
			activeTab: "places",
			tier2Tab: "types",
			selectedFloorId: null,

			// Selection
			selectedPlaceId: null,
			selectedSpaceIds: [],
			selectedSpaceTypeId: null,
			lastClickedSpaceId: null,

			// Filter mode
			isFilterMode: false,
			filterCategory: null,
			selectedFilterIds: [],

			// Display
			defaultCardMode: "mini",
			spaceCardModes: {},
			gridSize: 20,

			// Drag state
			isDragging: false,
			dragType: null,
			dragItemId: null,
			dragItemName: null,

			// Search
			searchQuery: "",

			// Detail panel
			detailPanelType: null,
			detailPanelId: null,

			// Modals
			isCreatePlaceModalOpen: false,
			isCreateSpaceModalOpen: false,
			createPlaceDefaults: { type: "Site", parentId: null },

			// Sort orders
			spaceOrder: null,

			// Animation
			isAnimating: false,
			animationKey: 0,
		}),
}));
