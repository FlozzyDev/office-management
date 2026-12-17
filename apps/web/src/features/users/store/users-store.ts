import { create } from "zustand";

export type SidebarTab = "users" | "roles" | "groups";

export type DragType = "role" | "group" | null;

export type DetailPanelType = "user" | "role" | "group" | "department" | null;

interface UsersUIState {
	// Sidebar tab navigation
	activeTab: SidebarTab;
	setActiveTab: (tab: SidebarTab) => void;

	// Drag state (for dragging roles/groups to users)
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

	// Selection (for bulk actions)
	selectedUserIds: string[];
	selectUser: (id: string, multiSelect?: boolean) => void;
	selectRange: (fromId: string, toId: string, allIds: string[]) => void;
	selectAll: (ids: string[]) => void;
	clearSelection: () => void;
	toggleSelection: (id: string) => void;

	// Floating toolbar position
	toolbarPosition: { x: number; y: number } | null;
	setToolbarPosition: (position: { x: number; y: number } | null) => void;

	// Search
	searchQuery: string;
	setSearchQuery: (query: string) => void;

	// Detail panel
	detailPanelType: DetailPanelType;
	detailPanelId: string | null;
	setDetailPanel: (type: DetailPanelType, id: string | null) => void;
	openUserDetail: (userId: string) => void;
	openRoleDetail: (roleId: string) => void;
	openGroupDetail: (groupId: string) => void;
	closeDetailPanel: () => void;

	// Last clicked (for shift+click range selection)
	lastClickedUserId: string | null;
	setLastClickedUserId: (id: string | null) => void;

	// Reset all state to defaults (called on page mount)
	reset: () => void;
}

export const useUsersUIStore = create<UsersUIState>()((set, get) => ({
	// Sidebar tab navigation
	activeTab: "users",
	setActiveTab: (activeTab) => set({ activeTab }),

	// Drag state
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

	// Selection
	selectedUserIds: [],
	selectUser: (id, multiSelect = false) => {
		if (multiSelect) {
			const current = get().selectedUserIds;
			if (current.includes(id)) {
				set({ selectedUserIds: current.filter((uid) => uid !== id) });
			} else {
				set({ selectedUserIds: [...current, id] });
			}
		} else {
			set({ selectedUserIds: [id] });
		}
		set({ lastClickedUserId: id });
	},
	selectRange: (fromId, toId, allIds) => {
		const fromIndex = allIds.indexOf(fromId);
		const toIndex = allIds.indexOf(toId);
		if (fromIndex === -1 || toIndex === -1) return;

		const start = Math.min(fromIndex, toIndex);
		const end = Math.max(fromIndex, toIndex);
		const rangeIds = allIds.slice(start, end + 1);

		set({ selectedUserIds: rangeIds, lastClickedUserId: toId });
	},
	selectAll: (ids) => set({ selectedUserIds: ids }),
	clearSelection: () => set({ selectedUserIds: [], lastClickedUserId: null }),
	toggleSelection: (id) => {
		const current = get().selectedUserIds;
		if (current.includes(id)) {
			set({ selectedUserIds: current.filter((uid) => uid !== id) });
		} else {
			set({ selectedUserIds: [...current, id] });
		}
	},

	// Floating toolbar position
	toolbarPosition: null,
	setToolbarPosition: (toolbarPosition) => set({ toolbarPosition }),

	// Search
	searchQuery: "",
	setSearchQuery: (searchQuery) => set({ searchQuery }),

	// Detail panel
	detailPanelType: null,
	detailPanelId: null,
	setDetailPanel: (type, id) => set({ detailPanelType: type, detailPanelId: id }),
	openUserDetail: (userId) => set({ detailPanelType: "user", detailPanelId: userId }),
	openRoleDetail: (roleId) =>
		// Clear user selection when opening role panel
		set({
			detailPanelType: "role",
			detailPanelId: roleId,
			selectedUserIds: [],
			lastClickedUserId: null,
		}),
	openGroupDetail: (groupId) =>
		// Clear user selection when opening group panel
		set({
			detailPanelType: "group",
			detailPanelId: groupId,
			selectedUserIds: [],
			lastClickedUserId: null,
		}),
	closeDetailPanel: () => set({ detailPanelType: null, detailPanelId: null }),

	// Last clicked
	lastClickedUserId: null,
	setLastClickedUserId: (lastClickedUserId) => set({ lastClickedUserId }),

	// ============================================
	// RESET - Called on page mount
	// ============================================
	reset: () =>
		set({
			// Navigation
			activeTab: "users",

			// Selection
			selectedUserIds: [],
			lastClickedUserId: null,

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

			// Toolbar
			toolbarPosition: null,
		}),
}));
