import { useEffect, useRef } from "react";
import { FEATURE_HELP } from "./feature-help-content";
import { useFeatureHelpStore } from "./feature-help-store";

/**
 * Floating help card. Mounted once globally in MapPage; reads `activeId`
 * from the feature-help store and renders the matching content.
 *
 * Behavior:
 * - Closes on "Got It", Escape, or click outside the card.
 * - Does not block canvas — it's purely informational.
 * - Anchored to the RIGHT of the clicked `?` icon (pre-clamped by
 *   FeatureHelpIcon past the FunctionPanel edge and inside the viewport),
 *   so the card appears where the user just clicked, never on top of the
 *   panel.
 */
export function FeatureHelpCard() {
	const activeId = useFeatureHelpStore((s) => s.activeId);
	const close = useFeatureHelpStore((s) => s.close);
	const cardRef = useRef<HTMLDivElement>(null);
	const anchor = useFeatureHelpStore((s) => s.anchor);
	const entry = activeId ? FEATURE_HELP[activeId] : undefined;

	useEffect(() => {
		if (!activeId) return;

		const handleKey = (e: KeyboardEvent) => {
			if (e.key === "Escape") close();
		};
		const handlePointer = (e: PointerEvent) => {
			if (!cardRef.current) return;
			if (e.target instanceof Node && cardRef.current.contains(e.target)) return;
			// Click on a help icon should swap content, not be treated as outside.
			if (
				e.target instanceof Element &&
				e.target.closest('[aria-label="Help"], [aria-label$=" help"]')
			) {
				return;
			}
			close();
		};

		window.addEventListener("keydown", handleKey);
		// Capture phase so we close before the canvas/panel handles the click.
		window.addEventListener("pointerdown", handlePointer, true);
		return () => {
			window.removeEventListener("keydown", handleKey);
			window.removeEventListener("pointerdown", handlePointer, true);
		};
	}, [activeId, close]);

	if (!activeId || !entry) return null;

	return (
		<div
			className="fixed z-50 top-[200px] left-[19.5rem] w-80 pointer-events-none"
			style={anchor ? { top: anchor.top, left: anchor.left } : undefined}
		>
			<div
				ref={cardRef}
				className="pointer-events-auto bg-white border border-gray-100 rounded-2xl shadow-lg shadow-black/5 p-4 max-h-[calc(100vh-16rem)] overflow-y-auto"
				style={
					// Clamp so the card never runs under the EditDrawer
					// (~130px) when positioned low on the screen.
					anchor ? { maxHeight: `calc(100vh - ${anchor.top}px - 146px)` } : undefined
				}
			>
				<h3 className="text-base font-semibold text-gray-900">{entry.title}</h3>
				<p className="mt-2 text-sm text-gray-600 leading-relaxed">
					{renderBody(entry.body, entry.bodyEmphasis)}
				</p>
				{entry.demo && (
					<div className="mt-3">
						<entry.demo />
					</div>
				)}
				{entry.hotkeys && entry.hotkeys.length > 0 && (
					<div className="mt-3 pt-3 border-t border-gray-100">
						<div className="text-[10px] font-semibold uppercase tracking-wider text-gray-500 mb-2">
							Tools
						</div>
						<div className="space-y-1.5">
							{entry.hotkeys.map((h) => (
								<div key={h.key} className="flex items-center gap-2 text-xs text-gray-700">
									<kbd className="inline-flex items-center justify-center min-w-[1.75rem] h-6 px-1.5 rounded-md bg-gray-100 border border-gray-200 text-[11px] font-mono font-semibold text-gray-900">
										{h.key}
									</kbd>
									<span>{h.description}</span>
								</div>
							))}
						</div>
					</div>
				)}
				<div className="mt-3 pt-3 border-t border-gray-100 flex items-center justify-end">
					<button
						type="button"
						onClick={close}
						className="rounded-full bg-pop-500 hover:bg-pop-600 text-white text-sm font-medium px-4 py-1.5 transition-colors"
					>
						Got It
					</button>
				</div>
			</div>
		</div>
	);
}

/** Render the body with the entry's `bodyEmphasis` substring underlined. */
function renderBody(body: string, emphasis?: string) {
	if (!emphasis || !body.includes(emphasis)) return <>{body}</>;
	const idx = body.indexOf(emphasis);
	return (
		<>
			{body.slice(0, idx)}
			<span className="underline decoration-orange-400 underline-offset-2">{emphasis}</span>
			{body.slice(idx + emphasis.length)}
		</>
	);
}
