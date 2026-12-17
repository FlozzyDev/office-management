/**
 * LabelEditPanel — admin mode floating panel for standalone text labels.
 *
 * Text + font size + color + delete. Labels are freeform annotations (no
 * template), so everything lives on the label itself. Edits go to the map
 * draft.
 */

import { Button, DetailPanel, DetailSection, Input } from "@/components";
import { FLOOR_LABEL_DEFAULT_COLOR, FLOOR_LABEL_DEFAULT_FONT_SIZE } from "@app/core-domain";
import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useState } from "react";
import { updateLabel } from "../../lib/map-draft";
import { editDraft } from "../../store/map-draft-store";
import type { LabelInstance } from "../../types";
import { LabelBackgroundSwatches } from "./LabelBackgroundSwatches";

const FONT_SIZE_PRESETS = [12, 14, 16, 20, 24, 32, 48, 64, 96, 128];

/** Width presets in world px; 0 = no wrap ("Auto"). */
const WIDTH_PRESETS: Array<{ value: number; name: string }> = [
	{ value: 0, name: "Auto" },
	{ value: 80, name: "Narrow (80px)" },
	{ value: 120, name: "Medium (120px)" },
	{ value: 160, name: "Wide (160px)" },
	{ value: 240, name: "Extra wide (240px)" },
];

/** COZY1.0 warm palette swatches (see styles/_tokens.css). */
const COLOR_PRESETS: Array<{ hex: string; name: string }> = [
	{ hex: "#2a2925", name: "Ink" },
	{ hex: "#5C9069", name: "Sage" },
	{ hex: "#3E8A7E", name: "Teal" },
	{ hex: "#A85E45", name: "Terracotta" },
	{ hex: "#DAA14A", name: "Amber" },
	{ hex: "#5B7FA6", name: "Blue" },
	{ hex: "#8a8680", name: "Gray" },
	{ hex: "#FAFBF6", name: "Cream" },
];

interface LabelEditPanelProps {
	label: LabelInstance;
	onClose: () => void;
	onDelete: (labelId: string) => void;
}

export function LabelEditPanel({ label, onClose, onDelete }: LabelEditPanelProps) {
	const textInputId = useId();

	const [text, setText] = useState(label.text);
	const [fontSize, setFontSize] = useState(label.fontSize ?? FLOOR_LABEL_DEFAULT_FONT_SIZE);
	const [color, setColor] = useState(label.color ?? FLOOR_LABEL_DEFAULT_COLOR);
	const [hasBackground, setHasBackground] = useState(label.hasBackground ?? false);
	const [backgroundColor, setBackgroundColor] = useState(label.backgroundColor);
	const [maxWidth, setMaxWidth] = useState(label.maxWidth ?? 0);

	// Sync local state when switching to a different label.
	// biome-ignore lint/correctness/useExhaustiveDependencies: syncs on label.id change
	useEffect(() => {
		setText(label.text);
		setFontSize(label.fontSize ?? FLOOR_LABEL_DEFAULT_FONT_SIZE);
		setColor(label.color ?? FLOOR_LABEL_DEFAULT_COLOR);
		setHasBackground(label.hasBackground ?? false);
		setBackgroundColor(label.backgroundColor);
		setMaxWidth(label.maxWidth ?? 0);
	}, [label.id]);

	const persist = useCallback(
		(updates: {
			text?: string;
			fontSize?: number;
			color?: string;
			hasBackground?: boolean;
			backgroundColor?: string;
			maxWidth?: number;
		}) => {
			editDraft((draft) => updateLabel(draft, label.id, updates));
		},
		[label.id],
	);

	// Commit the text edit (shared by blur + Enter). Never closes the panel.
	const commitText = useCallback(() => {
		const trimmed = text.trim();
		if (!trimmed || trimmed === label.text) return;
		void persist({ text: trimmed });
	}, [text, label.text, persist]);

	const handleFontSizeChange = useCallback(
		(size: number) => {
			setFontSize(size);
			void persist({ fontSize: size });
		},
		[persist],
	);

	const handleColorChange = useCallback(
		(hex: string) => {
			setColor(hex);
			void persist({ color: hex });
		},
		[persist],
	);

	const handleToggleBackground = useCallback(() => {
		const next = !hasBackground;
		setHasBackground(next);
		void persist({ hasBackground: next });
	}, [hasBackground, persist]);

	const handleBackgroundColorChange = useCallback(
		(hex: string) => {
			setBackgroundColor(hex);
			// Picking a color implies the background should be on.
			if (!hasBackground) setHasBackground(true);
			void persist({ backgroundColor: hex, hasBackground: true });
		},
		[hasBackground, persist],
	);

	const handleMaxWidthChange = useCallback(
		(value: number) => {
			setMaxWidth(value);
			void persist({ maxWidth: value || undefined });
		},
		[persist],
	);

	return (
		<DetailPanel title={label.text || "Label"} onClose={onClose} closeStyle="back" width="w-full">
			<DetailSection title="Text">
				<div>
					<label
						htmlFor={textInputId}
						className="block text-xs font-medium text-muted-foreground mb-1"
					>
						Label text
					</label>
					<Input
						id={textInputId}
						value={text}
						onChange={(e) => setText(e.target.value)}
						onBlur={commitText}
						onKeyDown={(e) => {
							// Enter commits the change immediately (canvas re-renders on
							// query invalidation) without closing the panel.
							if (e.key === "Enter") {
								e.preventDefault();
								commitText();
							}
						}}
						placeholder="Label text"
						className="text-sm"
					/>
				</div>
			</DetailSection>

			<DetailSection title="Font size">
				<div className="flex items-center gap-2">
					<select
						value={fontSize}
						onChange={(e) => handleFontSizeChange(Number(e.target.value))}
						className="rounded-xl border border-gray-100 bg-white px-3 py-1.5 text-sm focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all duration-150"
					>
						{FONT_SIZE_PRESETS.map((p) => (
							<option key={p} value={p}>
								{p}px
							</option>
						))}
					</select>
				</div>
			</DetailSection>

			<DetailSection title="Color">
				<div className="flex flex-wrap gap-2">
					{COLOR_PRESETS.map((c) => {
						const isActive = c.hex.toLowerCase() === color.toLowerCase();
						return (
							<button
								key={c.hex}
								type="button"
								title={c.name}
								aria-label={c.name}
								onClick={() => handleColorChange(c.hex)}
								className={`h-7 w-7 rounded-full border transition-all duration-150 ${
									isActive
										? "border-pop-500 ring-2 ring-pop-500/30"
										: "border-gray-200 hover:border-pop-300"
								}`}
								style={{ backgroundColor: c.hex }}
							/>
						);
					})}
				</div>
			</DetailSection>

			<DetailSection title="Width">
				<select
					value={maxWidth}
					onChange={(e) => handleMaxWidthChange(Number(e.target.value))}
					className="w-full rounded-xl border border-gray-100 bg-white px-3 py-1.5 text-sm focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all duration-150"
					aria-label="Label width"
				>
					{WIDTH_PRESETS.map((p) => (
						<option key={p.value} value={p.value}>
							{p.name}
						</option>
					))}
				</select>
				<p className="text-xs text-gray-400 pl-1 pt-1">
					Long text wraps onto new lines at the chosen width.
				</p>
			</DetailSection>

			<DetailSection title="Background">
				<button
					type="button"
					onClick={handleToggleBackground}
					className={`w-full px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${
						hasBackground ? "bg-pop-500 text-white" : "bg-pop-50 text-pop-700 hover:bg-pop-100"
					}`}
				>
					{hasBackground ? "Background On" : "Add Background"}
				</button>
				{hasBackground && (
					<div className="pt-2">
						<LabelBackgroundSwatches
							value={backgroundColor}
							onChange={handleBackgroundColorChange}
						/>
					</div>
				)}
				<p className="text-xs text-gray-400 pl-1 pt-1">
					A soft pill behind the text keeps it readable over busy floors.
				</p>
			</DetailSection>

			<DetailSection title="Actions">
				<div className="space-y-2">
					<Button variant="danger" className="w-full" onClick={() => onDelete(label.id)}>
						<Trash2 className="w-4 h-4 mr-2" />
						Delete
					</Button>
				</div>
			</DetailSection>
		</DetailPanel>
	);
}
