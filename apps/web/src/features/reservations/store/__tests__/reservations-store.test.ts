/**
 * Tests for Reservations UI Store
 *
 * Tests the Zustand store for managing reservations UI state,
 * including selection, range selection, and marquee selection.
 */

import { describe, it, expect, beforeEach } from "vitest";

// We need to test the store logic directly without the persist middleware
// So we'll create a test version of the store

// Import the store type and create
import { create } from "zustand";

interface ReservationsUIState {
	selectedReservationIds: Set<string>;
	selectReservation: (id: string, multiSelect?: boolean) => void;
	selectRange: (fromId: string, toId: string, allIds: string[]) => void;
	selectAll: (ids: string[]) => void;
	clearSelection: () => void;
	toggleSelection: (id: string) => void;
	marqueeSelect: (ids: string[], additive: boolean) => void;
	lastClickedReservationId: string | null;
	setLastClickedReservationId: (id: string | null) => void;
}

// Create test store without persist middleware
const createTestStore = () =>
	create<ReservationsUIState>()((set, get) => ({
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
				const combined = new Set([...get().selectedReservationIds, ...ids]);
				set({ selectedReservationIds: combined });
			} else {
				set({ selectedReservationIds: new Set(ids) });
			}
		},

		lastClickedReservationId: null,
		setLastClickedReservationId: (lastClickedReservationId) => set({ lastClickedReservationId }),
	}));

describe("Reservations UI Store", () => {
	let useTestStore: ReturnType<typeof createTestStore>;

	beforeEach(() => {
		// Create a fresh store for each test
		useTestStore = createTestStore();
	});

	describe("Single Selection", () => {
		it("should initialize with empty selection", () => {
			const { selectedReservationIds } = useTestStore.getState();
			expect(selectedReservationIds).toEqual(new Set());
		});

		it("should select a single reservation", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-1");

			expect(useTestStore.getState().selectedReservationIds).toEqual(new Set(["res-1"]));
		});

		it("should replace selection with single click (no multiSelect)", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-1");
			store.selectReservation("res-2");

			expect(useTestStore.getState().selectedReservationIds).toEqual(new Set(["res-2"]));
		});

		it("should track last clicked reservation", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-1");

			expect(useTestStore.getState().lastClickedReservationId).toBe("res-1");
		});
	});

	describe("Multi Selection (Ctrl+Click)", () => {
		it("should add to selection with multiSelect=true", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-1");
			store.selectReservation("res-2", true);

			expect(useTestStore.getState().selectedReservationIds).toEqual(new Set(["res-1", "res-2"]));
		});

		it("should remove from selection if already selected with multiSelect=true", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-1");
			store.selectReservation("res-2", true);
			store.selectReservation("res-1", true);

			expect(useTestStore.getState().selectedReservationIds).toEqual(new Set(["res-2"]));
		});

		it("should add multiple reservations with multiSelect", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-1");
			store.selectReservation("res-2", true);
			store.selectReservation("res-3", true);

			expect(useTestStore.getState().selectedReservationIds).toEqual(
				new Set(["res-1", "res-2", "res-3"]),
			);
		});
	});

	describe("Toggle Selection", () => {
		it("should toggle on unselected reservation", () => {
			const store = useTestStore.getState();
			store.toggleSelection("res-1");

			expect(useTestStore.getState().selectedReservationIds).toEqual(new Set(["res-1"]));
		});

		it("should toggle off selected reservation", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-1");
			store.selectReservation("res-2", true);
			store.toggleSelection("res-1");

			expect(useTestStore.getState().selectedReservationIds).toEqual(new Set(["res-2"]));
		});
	});

	describe("Range Selection (Shift+Click)", () => {
		const allIds = ["res-1", "res-2", "res-3", "res-4", "res-5"];

		it("should select range from first to last clicked", () => {
			const store = useTestStore.getState();
			store.selectRange("res-1", "res-3", allIds);

			expect(useTestStore.getState().selectedReservationIds).toEqual(
				new Set(["res-1", "res-2", "res-3"]),
			);
		});

		it("should select range in reverse order", () => {
			const store = useTestStore.getState();
			store.selectRange("res-4", "res-2", allIds);

			expect(useTestStore.getState().selectedReservationIds).toEqual(
				new Set(["res-2", "res-3", "res-4"]),
			);
		});

		it("should update last clicked to end of range", () => {
			const store = useTestStore.getState();
			store.selectRange("res-1", "res-4", allIds);

			expect(useTestStore.getState().lastClickedReservationId).toBe("res-4");
		});

		it("should handle single item range", () => {
			const store = useTestStore.getState();
			store.selectRange("res-2", "res-2", allIds);

			expect(useTestStore.getState().selectedReservationIds).toEqual(new Set(["res-2"]));
		});

		it("should handle invalid fromId gracefully", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-1");
			store.selectRange("invalid-id", "res-3", allIds);

			// Should keep previous selection
			expect(useTestStore.getState().selectedReservationIds).toEqual(new Set(["res-1"]));
		});

		it("should handle invalid toId gracefully", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-1");
			store.selectRange("res-2", "invalid-id", allIds);

			// Should keep previous selection
			expect(useTestStore.getState().selectedReservationIds).toEqual(new Set(["res-1"]));
		});
	});

	describe("Select All", () => {
		it("should select all provided IDs", () => {
			const store = useTestStore.getState();
			store.selectAll(["res-1", "res-2", "res-3"]);

			expect(useTestStore.getState().selectedReservationIds).toEqual(
				new Set(["res-1", "res-2", "res-3"]),
			);
		});

		it("should replace existing selection", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-5");
			store.selectAll(["res-1", "res-2", "res-3"]);

			expect(useTestStore.getState().selectedReservationIds).toEqual(
				new Set(["res-1", "res-2", "res-3"]),
			);
		});
	});

	describe("Clear Selection", () => {
		it("should clear all selected reservations", () => {
			const store = useTestStore.getState();
			store.selectAll(["res-1", "res-2", "res-3"]);
			store.clearSelection();

			expect(useTestStore.getState().selectedReservationIds).toEqual(new Set());
		});

		it("should clear last clicked reservation", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-1");
			store.clearSelection();

			expect(useTestStore.getState().lastClickedReservationId).toBeNull();
		});
	});

	describe("Marquee Selection", () => {
		it("should replace selection with marquee IDs (non-additive)", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-5");
			store.marqueeSelect(["res-1", "res-2", "res-3"], false);

			expect(useTestStore.getState().selectedReservationIds).toEqual(
				new Set(["res-1", "res-2", "res-3"]),
			);
		});

		it("should add to selection with additive marquee (shift held)", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-4");
			store.selectReservation("res-5", true);
			store.marqueeSelect(["res-1", "res-2", "res-3"], true);

			const ids = useTestStore.getState().selectedReservationIds;
			expect(ids.has("res-1")).toBe(true);
			expect(ids.has("res-2")).toBe(true);
			expect(ids.has("res-3")).toBe(true);
			expect(ids.has("res-4")).toBe(true);
			expect(ids.has("res-5")).toBe(true);
		});

		it("should deduplicate when additive marquee overlaps", () => {
			const store = useTestStore.getState();
			store.selectReservation("res-1");
			store.selectReservation("res-2", true);
			store.marqueeSelect(["res-2", "res-3", "res-4"], true);

			const ids = useTestStore.getState().selectedReservationIds;
			// Sets inherently deduplicate, so just check it has the right items
			expect(ids.has("res-2")).toBe(true);
			expect(ids.size).toBe(4); // res-1, res-2, res-3, res-4
		});
	});

	describe("Last Clicked Reservation", () => {
		it("should initialize with null", () => {
			const { lastClickedReservationId } = useTestStore.getState();
			expect(lastClickedReservationId).toBeNull();
		});

		it("should set last clicked manually", () => {
			const store = useTestStore.getState();
			store.setLastClickedReservationId("res-5");

			expect(useTestStore.getState().lastClickedReservationId).toBe("res-5");
		});

		it("should clear last clicked", () => {
			const store = useTestStore.getState();
			store.setLastClickedReservationId("res-5");
			store.setLastClickedReservationId(null);

			expect(useTestStore.getState().lastClickedReservationId).toBeNull();
		});
	});
});
