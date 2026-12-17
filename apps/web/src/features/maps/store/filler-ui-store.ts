/**
 * Tiny UI store for wall-filler intents that need to cross boundaries
 * between the keyboard handler (no UI) and the FillerEditPanel (owns the
 * modal). The keyboard's Delete key sets `pendingDeleteFillerId`; the panel
 * subscribes and shows the confirm modal — same UX whether the user clicked
 * the panel's Delete button or hit the key.
 */

import { create } from "zustand";

interface FillerUIState {
	pendingDeleteFillerId: string | null;
	requestDeleteFiller: (id: string) => void;
	clearPendingDelete: () => void;
}

export const useFillerUIStore = create<FillerUIState>((set) => ({
	pendingDeleteFillerId: null,
	requestDeleteFiller: (id) => set({ pendingDeleteFillerId: id }),
	clearPendingDelete: () => set({ pendingDeleteFillerId: null }),
}));
