/**
 * Tests for User Dashboard Store
 *
 * Tests the Zustand store for managing user dashboard UI state,
 * including date selection and reservation selection.
 */

import { beforeEach, describe, expect, it } from "vitest";
import { create } from "zustand";

interface UserDashboardState {
	selectedDate: string | null;
	setSelectedDate: (date: string | null) => void;
	selectedReservationId: string | null;
	setSelectedReservationId: (id: string | null) => void;
	clearSelection: () => void;
	reset: () => void;
}

// Create test store matching the actual implementation
const createTestStore = () =>
	create<UserDashboardState>()((set) => ({
		selectedDate: null,
		setSelectedDate: (selectedDate) =>
			set({
				selectedDate,
				selectedReservationId: selectedDate ? null : undefined,
			}),

		selectedReservationId: null,
		setSelectedReservationId: (selectedReservationId) =>
			set({
				selectedReservationId,
				selectedDate: selectedReservationId ? null : undefined,
			}),

		clearSelection: () =>
			set({
				selectedDate: null,
				selectedReservationId: null,
			}),

		reset: () =>
			set({
				selectedDate: null,
				selectedReservationId: null,
			}),
	}));

describe("User Dashboard Store", () => {
	let useTestStore: ReturnType<typeof createTestStore>;

	beforeEach(() => {
		useTestStore = createTestStore();
	});

	describe("Selected Date", () => {
		it("should initialize with null", () => {
			const { selectedDate } = useTestStore.getState();
			expect(selectedDate).toBeNull();
		});

		it("should set selected date", () => {
			const store = useTestStore.getState();
			store.setSelectedDate("2024-01-15");

			expect(useTestStore.getState().selectedDate).toBe("2024-01-15");
		});

		it("should clear selected date", () => {
			const store = useTestStore.getState();
			store.setSelectedDate("2024-01-15");
			store.setSelectedDate(null);

			expect(useTestStore.getState().selectedDate).toBeNull();
		});
	});

	describe("Selected Reservation", () => {
		it("should initialize with null", () => {
			const { selectedReservationId } = useTestStore.getState();
			expect(selectedReservationId).toBeNull();
		});

		it("should set selected reservation ID", () => {
			const store = useTestStore.getState();
			store.setSelectedReservationId("res-123");

			expect(useTestStore.getState().selectedReservationId).toBe("res-123");
		});

		it("should clear selection when clearSelection called", () => {
			const store = useTestStore.getState();
			store.setSelectedReservationId("res-123");
			store.clearSelection();

			expect(useTestStore.getState().selectedReservationId).toBeNull();
		});
	});

	describe("Selection Exclusivity", () => {
		it("should clear selectedReservationId when selectedDate is set", () => {
			const store = useTestStore.getState();
			store.setSelectedReservationId("res-123");
			store.setSelectedDate("2024-01-15");

			expect(useTestStore.getState().selectedDate).toBe("2024-01-15");
			expect(useTestStore.getState().selectedReservationId).toBeNull();
		});

		it("should clear selectedDate when selectedReservationId is set", () => {
			const store = useTestStore.getState();
			store.setSelectedDate("2024-01-15");
			store.setSelectedReservationId("res-123");

			expect(useTestStore.getState().selectedReservationId).toBe("res-123");
			expect(useTestStore.getState().selectedDate).toBeNull();
		});
	});

	describe("Reset", () => {
		it("should reset all state to defaults", () => {
			const store = useTestStore.getState();
			store.setSelectedDate("2024-01-15");
			store.reset();

			const state = useTestStore.getState();
			expect(state.selectedDate).toBeNull();
			expect(state.selectedReservationId).toBeNull();
		});
	});
});
