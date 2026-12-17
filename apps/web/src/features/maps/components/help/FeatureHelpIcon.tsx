import { HelpCircle } from "lucide-react";
import type { HelpId } from "./feature-help-content";
import { useFeatureHelpStore } from "./feature-help-store";

interface FeatureHelpIconProps {
	helpId: HelpId;
	/** Accessible label override. Defaults to "Help" — set when the icon's
	 * surrounding text doesn't make the feature clear. */
	label?: string;
}

/**
 * Inline help icon. Sized to sit next to a panel `<h3>` header (or beside
 * a tool button label) without disturbing the surrounding text rhythm.
 *
 * Clicking opens the global FeatureHelpCard with the registered content
 * for `helpId`. The card is purely informational — no glow, no blocker,
 * no step machine.
 */
/** Card width (w-80) + breathing room, for viewport clamping. */
const CARD_W = 336;

export function FeatureHelpIcon({ helpId, label = "Help" }: FeatureHelpIconProps) {
	const open = useFeatureHelpStore((s) => s.open);
	return (
		<button
			type="button"
			onClick={(e) => {
				// User-opened cards anchor to the RIGHT of the clicked icon —
				// nudged past the FunctionPanel's right edge so the card never
				// lies on top of the panel it explains, and clamped inside the
				// viewport.
				const r = e.currentTarget.getBoundingClientRect();
				const panel = document.querySelector('[data-testid="function-panel"]');
				const clearRight = panel ? Math.max(r.right, panel.getBoundingClientRect().right) : r.right;
				const left = Math.min(clearRight + 12, window.innerWidth - CARD_W);
				const top = Math.min(Math.max(r.top - 8, 16), window.innerHeight - 240);
				open(helpId, { top, left });
			}}
			aria-label={label}
			className="inline-flex items-center justify-center text-gray-300 hover:text-pop-600 transition-colors"
		>
			<HelpCircle className="w-4 h-4" aria-hidden="true" />
		</button>
	);
}
