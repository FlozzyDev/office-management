import { useEffect, useRef, useState } from "react";

export interface LabelTextEditorProps {
	/** Screen position (relative to the canvas container) to anchor the editor. */
	screenX: number;
	screenY: number;
	/** Existing text when editing; empty when creating a new label. */
	initialText: string;
	/** Commit the text. Empty/whitespace text is treated as a cancel by the parent. */
	onCommit: (text: string) => void;
	/** Cancel without committing (Escape / blur with no change on a new label). */
	onCancel: () => void;
}

/**
 * Inline on-canvas text editor for standalone labels.
 *
 * An absolutely-positioned <textarea> floated over the WebGL canvas at the
 * clicked world point (converted to screen space by the parent). Commits on
 * Enter (Shift+Enter inserts a newline) or blur; cancels on Escape. Keydown is
 * stopped from propagating so the canvas's window-level handlers (space-pan,
 * delete, arrow-nudge) don't fire while typing.
 *
 * FOCUS RACE: the editor mounts in response to the canvas click that created
 * it. The click's `pointerup`/`click` lands AFTER mount and would otherwise
 * blur the freshly-focused textarea (clicking the non-focusable canvas moves
 * focus to <body>), instantly committing empty text and unmounting the editor.
 * We defeat this by focusing inside `requestAnimationFrame` (runs after the
 * click settles) and ignoring any blur until that focus has happened (`ready`).
 */
export function LabelTextEditor({
	screenX,
	screenY,
	initialText,
	onCommit,
	onCancel,
}: LabelTextEditorProps) {
	const [text, setText] = useState(initialText);
	const [ready, setReady] = useState(false);
	const ref = useRef<HTMLTextAreaElement>(null);

	// Focus AFTER the opening click has fully settled (next animation frame),
	// then arm blur-to-commit. Focusing synchronously on mount loses a race
	// with the click's focus-to-<body>, which would blur+commit immediately.
	useEffect(() => {
		const raf = requestAnimationFrame(() => {
			const el = ref.current;
			if (el) {
				el.focus();
				el.select();
			}
			setReady(true);
		});
		return () => cancelAnimationFrame(raf);
	}, []);

	return (
		<textarea
			ref={ref}
			value={text}
			onChange={(e) => setText(e.target.value)}
			onKeyDown={(e) => {
				// Shield the canvas's window-level keyboard handlers while typing.
				e.stopPropagation();
				if (e.key === "Enter" && !e.shiftKey) {
					e.preventDefault();
					onCommit(text);
				} else if (e.key === "Escape") {
					e.preventDefault();
					onCancel();
				}
			}}
			onBlur={() => {
				// Ignore the incidental blur that fires before we've focused (the
				// opening click). Only a genuine user blur (after `ready`) commits.
				if (ready) onCommit(text);
			}}
			rows={1}
			placeholder="Type a label…"
			className="absolute z-50 -translate-x-1/2 -translate-y-1/2 resize-none rounded-lg border border-pop-400 bg-white/95 px-2 py-1 text-center font-semibold text-gray-800 shadow-md shadow-black/10 outline-none focus:ring-2 focus:ring-pop-500/30"
			style={{
				left: `${screenX}px`,
				top: `${screenY}px`,
				minWidth: "120px",
				fontFamily: "Nunito, DM Sans, Inter, sans-serif",
			}}
		/>
	);
}
