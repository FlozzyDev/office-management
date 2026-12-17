import { create } from "zustand";
import type { HelpId } from "./feature-help-content";

/**
 * Tiny store holding which (if any) feature help card is currently open.
 *
 * Single-active model: opening a second card replaces the first instead
 * of stacking. Mounted globally via FeatureHelpCard in MapPage so any
 * FeatureHelpIcon can drive the same overlay regardless of which panel
 * it lives in.
 *
 * `anchor` is where the card opens: to the right of the clicked `?` icon,
 * pre-clamped by FeatureHelpIcon so it clears the FunctionPanel and the
 * viewport.
 */
interface FeatureHelpState {
	activeId: HelpId | null;
	anchor: { top: number; left: number } | null;
	open: (id: HelpId, anchor: { top: number; left: number }) => void;
	close: () => void;
}

export const useFeatureHelpStore = create<FeatureHelpState>((set) => ({
	activeId: null,
	anchor: null,
	open: (id, anchor) => set({ activeId: id, anchor }),
	close: () => set({ activeId: null, anchor: null }),
}));
