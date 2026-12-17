/**
 * In-app navigation guard.
 *
 * The app runs on `BrowserRouter`, so react-router's `useBlocker` is not
 * available. Instead, a page that has something to protect (the map editor
 * with unsaved changes) registers ONE guard here, and every in-app navigation
 * that can leave such a page goes through `useGuardedNavigate` /
 * `confirmNavigation` — the top nav, "View all floors", the floor switcher.
 *
 * The guard answers "may we leave for `to`?" and may be async (it typically
 * opens a confirm modal and resolves with the user's choice). It is the
 * guard's job to tear its page's state down when it answers true.
 *
 * Browser back/forward and tab close are NOT covered here: `beforeunload`
 * (useAdminModeToggle) covers reload/close, and the map page resets its
 * editing session on unmount so a back-navigation can never carry edit
 * state onto another floor — it just can't ask first.
 */

export type NavigationGuard = (to: string) => boolean | Promise<boolean>;

let guard: NavigationGuard | null = null;

/** Install (or with null, remove) the single active guard. */
export function setNavigationGuard(next: NavigationGuard | null): void {
	guard = next;
}

/** True when a guard is installed — for tests and diagnostics. */
export function hasNavigationGuard(): boolean {
	return guard !== null;
}

/**
 * Ask the active guard whether navigating to `to` may proceed. No guard →
 * always true. A guard that throws counts as "allow" so a bug in one page's
 * guard can never trap the user on it.
 */
export async function confirmNavigation(to: string): Promise<boolean> {
	if (!guard) return true;
	try {
		return await guard(to);
	} catch (error) {
		console.error("[navigation-guard] guard threw — allowing navigation", error);
		return true;
	}
}
