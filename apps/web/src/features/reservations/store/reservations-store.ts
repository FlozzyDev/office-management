import { create } from "zustand";

export type PlaceType = "Site" | "Building" | "Floor";

interface ReservationsUIState {
	// Selection (for bulk actions)
	selectedReservationIds: Set<string>;
	selectReservation: (id: string, multiSelect?: boolean) => void;
	selectRange: (fromId: string, toId: string, allIds: string[]) => void;
	selectAll: (ids: string[]) => void;
	clearSelection: () => void;
	toggleSelection: (id: string) => void;
	marqueeSelect: (ids: string[], additive: boolean) => void;

	// Last clicked (for shift+click range selection)
	lastClickedReservationId: string | null;
	setLastClickedReservationId: (id: string | null) => void;

	// Reset all state to defaults (called on page mount)
	reset: () => void;
}

export const useReservationsUIStore = create<ReservationsUIState>()((set, get) => ({
	// Selection
	selectedReservationIds: new Set(),
	selectReservation: (id, multiSelect = false) => {
		const current = get().selectedReservationIds;
		const next = new Set(current);

		if (multiSelect) {
			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}
		} else {
			next.clear();
			next.add(id);
		}

		set({ selectedReservationIds: next, lastClickedReservationId: id });
	},
	selectRange: (fromId, toId, allIds) => {
		const fromIndex = allIds.indexOf(fromId);
		const toIndex = allIds.indexOf(toId);
		if (fromIndex === -1 || toIndex === -1) return;

		const start = Math.min(fromIndex, toIndex);
		const end = Math.max(fromIndex, toIndex);
		const rangeIds = allIds.slice(start, end + 1);

		set({
			selectedReservationIds: new Set(rangeIds),
			lastClickedReservationId: toId,
		});
	},
	selectAll: (ids) => set({ selectedReservationIds: new Set(ids) }),
	clearSelection: () =>
		set({
			selectedReservationIds: new Set(),
			lastClickedReservationId: null,
		}),
	toggleSelection: (id) => {
		const current = get().selectedReservationIds;
		const next = new Set(current);
		if (next.has(id)) {
			next.delete(id);
		} else {
			next.add(id);
		}
		set({ selectedReservationIds: next });
	},
	marqueeSelect: (ids, additive) => {
		if (additive) {
			// Add to existing selection (shift held)
			const combined = new Set([...get().selectedReservationIds, ...ids]);
			set({ selectedReservationIds: combined });
		} else {
			// Replace selection
			set({ selectedReservationIds: new Set(ids) });
		}
	},

	// Last clicked
	lastClickedReservationId: null,
	setLastClickedReservationId: (lastClickedReservationId) => set({ lastClickedReservationId }),

	// ============================================
	// RESET - Called on page mount
	// ============================================
	reset: () =>
		set({
			// Selection
			selectedReservationIds: new Set(),
			lastClickedReservationId: null,
		}),
}));
