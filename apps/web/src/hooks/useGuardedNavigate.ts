import { confirmNavigation } from "@/lib/navigation-guard";
import { useCallback } from "react";
import { type NavigateOptions, useNavigate } from "react-router-dom";

/**
 * `useNavigate` that first asks the active navigation guard (see
 * `lib/navigation-guard.ts`). Use it for any navigation that can take the
 * user off a page with unsaved work — the top nav, in-map "View all floors",
 * the floor switcher. Resolves after the navigation happened, or after the
 * guard declined (then nothing happens).
 */
export function useGuardedNavigate(): (to: string, options?: NavigateOptions) => Promise<void> {
	const navigate = useNavigate();
	return useCallback(
		async (to: string, options?: NavigateOptions) => {
			if (!(await confirmNavigation(to))) return;
			navigate(to, options);
		},
		[navigate],
	);
}
