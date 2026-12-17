import { useEffect, useState } from "react";

/** jsdom (unit tests) has no matchMedia — treat that as "doesn't match". */
function canMatchMedia(): boolean {
	return typeof window !== "undefined" && typeof window.matchMedia === "function";
}

/**
 * Reactive media-query hook (safe under jsdom/SSR: resolves to false when
 * matchMedia isn't available).
 */
export function useMediaQuery(query: string): boolean {
	const [matches, setMatches] = useState(() =>
		canMatchMedia() ? window.matchMedia(query).matches : false,
	);

	useEffect(() => {
		if (!canMatchMedia()) return;
		const mql = window.matchMedia(query);
		const onChange = (e: MediaQueryListEvent) => setMatches(e.matches);
		setMatches(mql.matches);
		mql.addEventListener("change", onChange);
		return () => mql.removeEventListener("change", onChange);
	}, [query]);

	return matches;
}

/** Below Tailwind's `sm` breakpoint — the app's "mobile" tier. */
export function useIsMobile(): boolean {
	return useMediaQuery("(max-width: 639px)");
}

/** Touch-first device (no fine pointer) — gates hover-only affordances. */
export function useCoarsePointer(): boolean {
	return useMediaQuery("(pointer: coarse)");
}
