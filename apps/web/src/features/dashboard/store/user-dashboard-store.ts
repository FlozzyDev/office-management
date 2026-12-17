import { create } from "zustand";

export type ViewMode = "week" | "month";

interface UserDashboardState {
	// Selected date (opens right sidebar with day details)
	selectedDate: string | null;
	setSelectedDate: (date: string | null) => void;

	// Selected reservation ID (drills into reservation details in right sidebar)
	selectedReservationId: string | null;
	setSelectedReservationId: (id: string | null) => void;

	// Clear all selections
	clearSelection: () => void;

	// Reset store to defaults
	reset: () => void;
}

export const useUserDashboardStore = create<UserDashboardState>()((set) => ({
	// Selected date
	selectedDate: null,
	setSelectedDate: (selectedDate) =>
		set({
			selectedDate,
			// Clear reservation selection when selecting a new date
			selectedReservationId: null,
		}),

	// Selected reservation - preserves selectedDate so we can navigate back
	selectedReservationId: null,
	setSelectedReservationId: (selectedReservationId) => set({ selectedReservationId }),

	// Clear all selections
	clearSelection: () =>
		set({
			selectedDate: null,
			selectedReservationId: null,
		}),

	// Reset to defaults
	reset: () =>
		set({
			selectedDate: null,
			selectedReservationId: null,
		}),
}));
